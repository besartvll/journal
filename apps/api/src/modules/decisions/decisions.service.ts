import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@jms/database";
import { PERMISSIONS, type WorkflowAction } from "@jms/shared";
import type { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { CommunicationsService } from "../communications/communications.service";
import { ManuscriptTransitionService } from "../workflow/manuscript-transition.service";
import { WorkflowEventsService } from "../workflow/workflow-events.service";
import { CreateDecisionDto } from "./dto";

const finalDecisionActions: Partial<Record<string, WorkflowAction>> = {
  ACCEPT: "ACCEPT_MANUSCRIPT",
  MINOR_REVISION: "REQUEST_MINOR_REVISION",
  MAJOR_REVISION: "REQUEST_MAJOR_REVISION",
  REJECT: "REJECT_MANUSCRIPT",
};

@Injectable()
export class DecisionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly communications: CommunicationsService,
    private readonly transitions: ManuscriptTransitionService,
    private readonly events: WorkflowEventsService,
  ) {}

  async create(dto: CreateDecisionDto, user: RequestUser) {
    const action = finalDecisionActions[dto.decisionType];

    if (!action) {
      throw new BadRequestException(
        "This endpoint only accepts ACCEPT, MINOR_REVISION, MAJOR_REVISION, or REJECT as final peer-review decisions",
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.findUniqueOrThrow({
        where: { id: dto.manuscriptId },
        include: {
          authors: {
            include: { author: true },
            orderBy: { authorOrder: "asc" },
          },
          journal: true,
          versions: {
            where: { id: dto.versionId },
            select: { id: true },
          },
          editorAssignments: {
            where: {
              editorId: user.sub,
              active: true,
            },
            select: {
              id: true,
              assignmentRole: true,
            },
          },
        },
      });

      const globalAdministrator = user.roleKeys.includes(
        "SYSTEM_ADMINISTRATOR",
      );

      const journalAllowed =
        globalAdministrator ||
        !user.journalIds.length ||
        user.journalIds.includes(manuscript.journalId);

      if (!journalAllowed) {
        throw new NotFoundException("Manuscript not found");
      }

      if (!manuscript.versions.length) {
        throw new BadRequestException(
          "Version does not belong to manuscript",
        );
      }

      if (manuscript.currentVersionId !== dto.versionId) {
        throw new BadRequestException(
          "A final editorial decision must apply to the current manuscript version",
        );
      }

      const canApproveJournalWide =
        user.permissions.includes(PERMISSIONS.decisionsApprove) &&
        user.permissions.includes(PERMISSIONS.manuscriptsReadAll);

      if (
        !globalAdministrator &&
        !canApproveJournalWide &&
        !manuscript.editorAssignments.length &&
        manuscript.handlingEditorId !== user.sub
      ) {
        throw new NotFoundException("Manuscript not found");
      }

      if (manuscript.status !== "AWAITING_EDITORIAL_DECISION") {
        throw new BadRequestException(
          "Manuscript is not awaiting a final editorial decision",
        );
      }

      const round = await tx.reviewRound.findFirst({
        where: {
          manuscriptId: manuscript.id,
          versionId: dto.versionId,
        },
        orderBy: {
          roundNumber: "desc",
        },
      });

      if (!round) {
        throw new BadRequestException(
          "A completed review round is required before a final editorial decision",
        );
      }

      if (round.status !== "REVIEWS_COMPLETED") {
        throw new BadRequestException(
          "The review round must be completed before a final editorial decision",
        );
      }

      if (
        !round.handlingEditorRecommendation ||
        !round.handlingEditorRationale ||
        !round.handlingEditorRecommendedById ||
        !round.handlingEditorRecommendedAt
      ) {
        throw new BadRequestException(
          "A Handling Editor recommendation is required before a final editorial decision",
        );
      }

      const decision = await tx.editorialDecision.create({
        data: {
          manuscriptId: manuscript.id,
          versionId: dto.versionId,
          decisionType: dto.decisionType,
          decisionMakerId: user.sub,
          handlingEditorRecommendation:
            round.handlingEditorRecommendation,
          editorInChiefApprovalId: user.sub,
          decisionLetter: dto.decisionLetter,
          includedReviewerComments: dto.includedReviewerComments,
          revisionDueAt: dto.revisionDueAt
            ? new Date(dto.revisionDueAt)
            : undefined,
          immutableSnapshot: {
            decisionType: dto.decisionType,
            decisionLetter: dto.decisionLetter,
            includedReviewerComments:
              dto.includedReviewerComments,
            handlingEditorRecommendation:
              round.handlingEditorRecommendation,
            handlingEditorRationale:
              round.handlingEditorRationale,
            handlingEditorRecommendedById:
              round.handlingEditorRecommendedById,
            handlingEditorRecommendedAt:
              round.handlingEditorRecommendedAt.toISOString(),
            approvedBy: user.email,
          },
          notes: dto.notes,
        },
      });

      const transitioned = await this.transitions.apply(tx, {
        manuscriptId: manuscript.id,
        action,
        actor: user,
        reason: `Editor-in-Chief final decision: ${dto.decisionType}.`,
        metadata: {
          editorialDecisionId: decision.id,
          decisionType: dto.decisionType,
          handlingEditorRecommendation:
            round.handlingEditorRecommendation,
        },
      });

      await tx.manuscript.update({
        where: {
          id: manuscript.id,
        },
        data: {
          latestDecisionId: decision.id,
          decisionDate: decision.decisionDate,
        },
      });

      if (
        ["MAJOR_REVISION", "MINOR_REVISION"].includes(
          dto.decisionType,
        )
      ) {
        const previousRevision = await tx.revisionRequest.aggregate({
          where: {
            manuscriptId: manuscript.id,
          },
          _max: {
            versionNumber: true,
          },
        });

        const revisionNumber =
          (previousRevision._max.versionNumber ?? 0) + 1;

        await tx.revisionRequest.create({
          data: {
            manuscriptId: manuscript.id,
            versionId: dto.versionId,
            versionNumber: revisionNumber,
            revisionType:
              dto.decisionType === "MAJOR_REVISION"
                ? "Major Revision"
                : "Minor Revision",
            decisionDate: decision.decisionDate,
            revisionRequestedAt: new Date(),
            revisionDueAt: dto.revisionDueAt
              ? new Date(dto.revisionDueAt)
              : undefined,
            handlingEditorId: manuscript.handlingEditorId,
            decision: dto.decisionType,
            status: "Requested",
          },
        });
      }

      const corresponding = manuscript.authors.find(
        (author) => author.isCorresponding,
      );

      return {
        decision,
        recordedEmails: transitioned.recordedEmails,
        communication: {
          manuscriptId: manuscript.id,
          versionId: dto.versionId,
          toEmail:
            corresponding?.author.email ??
            manuscript.journal.contactEmail,
          ccEmails: manuscript.authors
            .filter((author) => !author.isCorresponding)
            .map((author) => author.author.email),
          subject: `Final Decision - ${manuscript.manuscriptId}`,
        },
      };
    });

    await this.events.dispatch(result.recordedEmails);

    await this.communications.logSystemEmail({
      manuscriptId: result.communication.manuscriptId,
      versionId: result.communication.versionId,
      toEmail: result.communication.toEmail,
      ccEmails: result.communication.ccEmails,
      recipientType: "Authors",
      communicationType: "Final Decision",
      subject: result.communication.subject,
      relatedEditorialDecisionId: result.decision.id,
      notes:
        "Decision letter queued and immutable decision record saved.",
    });

    await this.audit.log({
      userId: user.sub,
      action: "decision.create",
      entityType: "EditorialDecision",
      entityId: result.decision.id,
      newValues: {
        decisionType: dto.decisionType,
      },
    });

    return result.decision;
  }

  list(user: RequestUser) {
    const canReadAll = user.permissions.includes(
      PERMISSIONS.manuscriptsReadAll,
    );

    if (!canReadAll) {
      const manuscriptAccess: Prisma.ManuscriptWhereInput[] = [];

      if (user.permissions.includes(PERMISSIONS.manuscriptsReadOwn)) {
        manuscriptAccess.push(
          {
            createdById: user.sub,
          },
          {
            authors: {
              some: {
                author: {
                  userId: user.sub,
                },
              },
            },
          },
        );
      }

      if (
        user.permissions.includes(
          PERMISSIONS.manuscriptsReadAssigned,
        )
      ) {
        manuscriptAccess.push(
          {
            handlingEditorId: user.sub,
          },
          {
            editorAssignments: {
              some: {
                editorId: user.sub,
                active: true,
              },
            },
          },
        );
      }

      return this.prisma.editorialDecision.findMany({
        where: {
          manuscript: {
            OR: manuscriptAccess.length
              ? manuscriptAccess
              : [
                  {
                    id: "00000000-0000-0000-0000-000000000000",
                  },
                ],
          },
        },
        select: {
          id: true,
          manuscriptId: true,
          versionId: true,
          decisionType: true,
          decisionDate: true,
          handlingEditorRecommendation: true,
          editorInChiefApprovalId: true,
          decisionLetter: true,
          includedReviewerComments: true,
          revisionDueAt: true,
          manuscript: {
            select: {
              id: true,
              manuscriptId: true,
              title: true,
              status: true,
            },
          },
        },
        orderBy: {
          decisionDate: "desc",
        },
      });
    }

    return this.prisma.editorialDecision.findMany({
      where:
        user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
        !user.journalIds.length
          ? {}
          : {
              manuscript: {
                journalId: {
                  in: user.journalIds,
                },
              },
            },
      include: {
        manuscript: true,
        version: true,
      },
      orderBy: {
        decisionDate: "desc",
      },
    });
  }
}