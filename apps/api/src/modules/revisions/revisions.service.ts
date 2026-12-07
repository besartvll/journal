import { buildRevisionSubmittedEmail } from "../communications/revision-submitted-email";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@jms/database";
import { formatVersionId } from "@jms/shared";
import type { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { CommunicationsService } from "../communications/communications.service";
import { ReviewRoundsService } from "../editor-assignments/review-rounds.service";
import { ManuscriptTransitionService } from "../workflow/manuscript-transition.service";
import { WorkflowEventsService } from "../workflow/workflow-events.service";

type RevisionSourceVersion = Prisma.ManuscriptVersionGetPayload<{
  include: {
    files: true;
    versionFiles: { include: { manuscriptFile: true } };
  };
}>;

@Injectable()
export class RevisionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly communications: CommunicationsService,
    private readonly transitions: ManuscriptTransitionService,
    private readonly events: WorkflowEventsService,
    private readonly reviewRounds: ReviewRoundsService,
  ) {}

  private async createRevisionVersion(
    tx: Prisma.TransactionClient,
    manuscript: {
      id: string;
      manuscriptId: string | null;
      title: string;
      abstract: string;
    },
    sourceVersion: RevisionSourceVersion,
    user: RequestUser,
  ) {
    const latest = await tx.manuscriptVersion.findFirst({
      where: { manuscriptId: manuscript.id },
      orderBy: { versionNumber: "desc" },
      select: { versionNumber: true },
    });

    const versionNumber = (latest?.versionNumber ?? 0) + 1;

    const version = await tx.manuscriptVersion.create({
      data: {
        manuscriptId: manuscript.id,
        versionNumber,
        versionId: formatVersionId(
          manuscript.manuscriptId ?? manuscript.id,
          versionNumber,
        ),
        titleSnapshot: manuscript.title,
        abstractSnapshot: manuscript.abstract,
        status: "DRAFT",
        submittedAt: new Date(),
        metadataSnapshot:
          sourceVersion.metadataSnapshot as Prisma.InputJsonValue,
      },
    });

    const linkedFileIds = sourceVersion.versionFiles
      .map((link) => link.manuscriptFile)
      .filter(
        (file) =>
          file.active &&
          !file.deletedAt &&
          ["UPLOADED", "APPROVED"].includes(file.processingStatus),
      )
      .map((file) => file.id);

    const inheritedFileIds =
      linkedFileIds.length > 0
        ? linkedFileIds
        : sourceVersion.files
            .filter(
              (file) =>
                file.active &&
                !file.deletedAt &&
                ["UPLOADED", "APPROVED"].includes(file.processingStatus),
            )
            .map((file) => file.id);

    if (inheritedFileIds.length > 0) {
      await tx.manuscriptVersionFile.createMany({
        data: [...new Set(inheritedFileIds)].map((manuscriptFileId) => ({
          manuscriptVersionId: version.id,
          manuscriptFileId,
          inherited: true,
        })),
        skipDuplicates: true,
      });
    }

    await tx.manuscript.update({
      where: { id: manuscript.id },
      data: {
        currentVersionId: version.id,
        updatedById: user.sub,
      },
    });

    return version;
  }

  async startRevision(manuscriptId: string, user: RequestUser) {
    return this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.findFirst({
        where: {
          id: manuscriptId,
          deletedAt: null,
          status: {
            in: ["MINOR_REVISION_REQUESTED", "MAJOR_REVISION_REQUESTED"],
          },
          createdById: user.sub,
        },
        include: {
          currentVersion: {
            include: {
              files: true,
              versionFiles: {
                include: { manuscriptFile: true },
              },
            },
          },
        },
      });

      if (!manuscript || !manuscript.currentVersion) {
        throw new NotFoundException("Manuscript not found");
      }

      const revisionRequest = await tx.revisionRequest.findFirst({
        where: {
          manuscriptId: manuscript.id,
          status: "Requested",
        },
        orderBy: {
          revisionRequestedAt: "desc",
        },
      });

      if (!revisionRequest) {
        throw new NotFoundException("Active revision request not found");
      }

      if (manuscript.currentVersionId !== revisionRequest.versionId) {
        throw new ConflictException(
          "A revision draft has already been created for this request",
        );
      }

      return this.createRevisionVersion(
        tx,
        manuscript,
        manuscript.currentVersion,
        user,
      );
    });
  }

  async submitRevision(manuscriptId: string, user: RequestUser) {
    const result = await this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.findFirst({
        where: {
          id: manuscriptId,
          deletedAt: null,
          status: {
            in: ["MINOR_REVISION_REQUESTED", "MAJOR_REVISION_REQUESTED"],
          },
          createdById: user.sub,
        },
        select: {
          id: true,
          manuscriptId: true,
          title: true,
          currentVersionId: true,
          handlingEditorId: true,
          journal: {
            select: { contactEmail: true, name: true, shortName: true },
          },
          currentVersion: {
            select: {
              id: true,
              versionId: true,
              versionNumber: true,
              status: true,
            },
          },
        },
      });

      if (
        !manuscript ||
        !manuscript.currentVersionId ||
        !manuscript.currentVersion
      ) {
        throw new NotFoundException("Manuscript not found");
      }

      if (manuscript.currentVersion.status !== "DRAFT") {
        throw new ConflictException(
          "The current revision version is not an editable draft",
        );
      }

      const revisionRequest = await tx.revisionRequest.findFirst({
        where: {
          manuscriptId: manuscript.id,
          status: "Requested",
        },
        orderBy: {
          revisionRequestedAt: "desc",
        },
      });

      if (!revisionRequest) {
        throw new NotFoundException("Active revision request not found");
      }

      if (revisionRequest.versionId === manuscript.currentVersionId) {
        throw new ConflictException(
          "A revision draft must be created before submission",
        );
      }

      const revisionFiles = await tx.manuscriptVersionFile.findMany({
        where: {
          manuscriptVersionId: manuscript.currentVersionId,
          inherited: false,
          manuscriptFile: {
            active: true,
            deletedAt: null,
            processingStatus: {
              in: ["UPLOADED", "APPROVED"],
            },
          },
        },
        include: {
          manuscriptFile: true,
        },
      });

      const filesByCategory = new Map(
        revisionFiles.map((link) => [
          link.manuscriptFile.category,
          link.manuscriptFile,
        ]),
      );

      const responseLetter = filesByCategory.get("AUTHOR_RESPONSE_LETTER");
      const cleanRevision = filesByCategory.get("CLEAN_REVISION");
      const markedRevision = filesByCategory.get("MARKED_REVISION");
      const revisedManuscript = filesByCategory.get("REVISED_MANUSCRIPT");

      if (!responseLetter) {
        throw new BadRequestException(
          "An author response letter is required before submitting the revision",
        );
      }

      if (!cleanRevision) {
        throw new BadRequestException(
          "A clean revised manuscript is required before submitting the revision",
        );
      }

      const now = new Date();

      await tx.manuscriptVersion.update({
        where: {
          id: manuscript.currentVersionId,
        },
        data: {
          status: "REVISION_SUBMITTED",
          submittedAt: now,
          submittedById: user.sub,
          lockedAt: now,
        },
      });

      const updatedRevisionRequest = await tx.revisionRequest.update({
        where: {
          id: revisionRequest.id,
        },
        data: {
          status: "Submitted",
          revisedManuscriptReceivedAt: now,
          authorResponseLetterFileId: responseLetter.id,
          revisedManuscriptFileId: revisedManuscript?.id,
          markedManuscriptFileId: markedRevision?.id,
          cleanManuscriptFileId: cleanRevision.id,
        },
      });

      const handlingEditor = manuscript.handlingEditorId
        ? await tx.user.findUnique({
            where: {
              id: manuscript.handlingEditorId,
            },
            select: {
              email: true,
            },
          })
        : null;

      const transitioned = await this.transitions.apply(tx, {
        manuscriptId: manuscript.id,
        action: "SUBMIT_REVISION",
        actor: user,
        reason: `Revision version ${manuscript.currentVersion.versionNumber} submitted by the author.`,
        metadata: {
          revisionRequestId: revisionRequest.id,
          versionId: manuscript.currentVersionId,
          versionNumber: manuscript.currentVersion.versionNumber,
        },
      });

      const continuity = await this.reviewRounds.continueRevisionAutomatically(
        tx,
        manuscript.id,
        user,
      );
      const currentState = await tx.manuscript.findFirst({
        where: { id: manuscript.id },
        select: { status: true },
      });
      if (!currentState) {
        throw new NotFoundException(
          "Manuscript state not found after revision continuity",
        );
      }

      return {
        revisionRequest: updatedRevisionRequest,
        versionId: manuscript.currentVersionId,
        manuscriptReference: manuscript.manuscriptId,
        recordedEmails: [
          ...transitioned.recordedEmails,
          ...continuity.recordedEmails,
        ],
        communication: {
          manuscriptId: manuscript.id,
          versionId: manuscript.currentVersionId,
          toEmail: handlingEditor?.email ?? manuscript.journal.contactEmail,
          subject: `Revision Submitted - ${manuscript.manuscriptId}`,
          title: manuscript.title,
          journal: {
            name: manuscript.journal.name,
            shortName: manuscript.journal.shortName,
          },
          status: currentState.status,
          versionCode: manuscript.currentVersion.versionId,
          versionNumber: manuscript.currentVersion.versionNumber,
        },
      };
    });

    await this.events.dispatch(result.recordedEmails);

    const revisionEmail = buildRevisionSubmittedEmail({
      journal: result.communication.journal,
      manuscriptReference:
        result.manuscriptReference ?? result.communication.manuscriptId,
      manuscriptTitle: result.communication.title,
      versionCode: result.communication.versionCode,
      versionNumber: result.communication.versionNumber,
      status: result.communication.status,
    });

    await this.communications.logSystemEmail({
      manuscriptId: result.communication.manuscriptId,
      versionId: result.communication.versionId,
      toEmail: result.communication.toEmail,
      ccEmails: [],
      recipientType: "Editor",
      communicationType: "Revision Submitted",
      subject: result.communication.subject,
      plainTextBody: revisionEmail.text,
      htmlBody: revisionEmail.html,
      notes: "Author revision received and reviewer continuity initiated.",
    });

    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "revision.submit",
      entityType: "RevisionRequest",
      entityId: result.revisionRequest.id,
      manuscriptId: result.communication.manuscriptId,
      versionId: result.versionId,
      newValues: {
        status: "Submitted",
        manuscriptReference: result.manuscriptReference,
      },
    });

    return result.revisionRequest;
  }
}
