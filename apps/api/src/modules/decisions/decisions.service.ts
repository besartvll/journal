import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PERMISSIONS } from "@jms/shared";
import type { Prisma } from "@jms/database";
import { PrismaService } from "../../prisma/prisma.service";
import { RequestUser } from "../../common/current-user.decorator";
import { AuditService } from "../audit/audit.service";
import { CommunicationsService } from "../communications/communications.service";
import { CreateDecisionDto } from "./dto";

const decisionStatus: Record<string, string> = {
  DESK_REJECT: "DESK_REJECTED",
  REJECT: "REJECTED",
  MAJOR_REVISION: "MAJOR_REVISION_REQUESTED",
  MINOR_REVISION: "MINOR_REVISION_REQUESTED",
  ACCEPT: "ACCEPTED",
  WITHDRAWN: "WITHDRAWN",
  ADMINISTRATIVE_CLOSURE: "ARCHIVED",
};

@Injectable()
export class DecisionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly communications: CommunicationsService,
  ) {}

  async create(dto: CreateDecisionDto, user: RequestUser) {
    return this.prisma.$transaction(async (tx) => {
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
            where: { editorId: user.sub, active: true },
            select: { id: true },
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
      if (!journalAllowed) throw new NotFoundException("Manuscript not found");
      if (!manuscript.versions.length) {
        throw new BadRequestException("Version does not belong to manuscript");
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
      if (
        ![
          "UNDER_INITIAL_EDITORIAL_REVIEW",
          "REVIEWS_COMPLETED",
          "AWAITING_EDITORIAL_DECISION",
        ].includes(manuscript.status)
      ) {
        throw new BadRequestException(
          "Manuscript is not eligible for a final decision",
        );
      }
      const decision = await tx.editorialDecision.create({
        data: {
          manuscriptId: dto.manuscriptId,
          versionId: dto.versionId,
          decisionType: dto.decisionType,
          decisionMakerId: user.sub,
          handlingEditorRecommendation: dto.handlingEditorRecommendation,
          decisionLetter: dto.decisionLetter,
          includedReviewerComments: dto.includedReviewerComments,
          revisionDueAt: dto.revisionDueAt
            ? new Date(dto.revisionDueAt)
            : undefined,
          immutableSnapshot: {
            decisionType: dto.decisionType,
            decisionLetter: dto.decisionLetter,
            includedReviewerComments: dto.includedReviewerComments,
            createdBy: user.email,
          },
          notes: dto.notes,
        },
      });
      await tx.manuscript.update({
        where: { id: dto.manuscriptId },
        data: {
          status: decisionStatus[dto.decisionType] as never,
          latestDecisionId: decision.id,
          decisionDate: decision.decisionDate,
        },
      });
      await tx.manuscriptStatusHistory.create({
        data: {
          manuscriptId: dto.manuscriptId,
          versionId: dto.versionId,
          previousStatus: manuscript.status,
          newStatus: decisionStatus[dto.decisionType] as never,
          changedById: user.sub,
          reason: dto.decisionType,
          editorialDecisionId: decision.id,
        },
      });
      if (["MAJOR_REVISION", "MINOR_REVISION"].includes(dto.decisionType)) {
        await tx.revisionRequest.create({
          data: {
            manuscriptId: dto.manuscriptId,
            versionId: dto.versionId,
            versionNumber: 1,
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
      await this.communications.logSystemEmail({
        manuscriptId: dto.manuscriptId,
        versionId: dto.versionId,
        toEmail: corresponding?.author.email ?? manuscript.journal.contactEmail,
        ccEmails: manuscript.authors
          .filter((author) => !author.isCorresponding)
          .map((author) => author.author.email),
        recipientType: "Authors",
        communicationType: "Final Decision",
        subject: `Final Decision - ${manuscript.manuscriptId}`,
        relatedEditorialDecisionId: decision.id,
        notes: "Decision letter queued and immutable decision record saved.",
      });
      await this.audit.log({
        userId: user.sub,
        action: "decision.create",
        entityType: "EditorialDecision",
        entityId: decision.id,
        newValues: { decisionType: dto.decisionType },
      });
      return decision;
    });
  }

  list(user: RequestUser) {
    const canReadAll = user.permissions.includes(
      PERMISSIONS.manuscriptsReadAll,
    );
    if (!canReadAll) {
      const manuscriptAccess: Prisma.ManuscriptWhereInput[] = [];
      if (user.permissions.includes(PERMISSIONS.manuscriptsReadOwn)) {
        manuscriptAccess.push(
          { createdById: user.sub },
          { authors: { some: { author: { userId: user.sub } } } },
        );
      }
      if (user.permissions.includes(PERMISSIONS.manuscriptsReadAssigned)) {
        manuscriptAccess.push(
          { handlingEditorId: user.sub },
          {
            editorAssignments: {
              some: { editorId: user.sub, active: true },
            },
          },
        );
      }
      return this.prisma.editorialDecision.findMany({
        where: {
          manuscript: {
            OR: manuscriptAccess.length
              ? manuscriptAccess
              : [{ id: "00000000-0000-0000-0000-000000000000" }],
          },
        },
        select: {
          id: true,
          manuscriptId: true,
          versionId: true,
          decisionType: true,
          decisionDate: true,
          decisionLetter: true,
          includedReviewerComments: true,
          revisionDueAt: true,
          manuscript: {
            select: { id: true, manuscriptId: true, title: true, status: true },
          },
        },
        orderBy: { decisionDate: "desc" },
      });
    }
    return this.prisma.editorialDecision.findMany({
      where:
        user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
        !user.journalIds.length
          ? {}
          : { manuscript: { journalId: { in: user.journalIds } } },
      include: { manuscript: true, version: true },
      orderBy: { decisionDate: "desc" },
    });
  }
}
