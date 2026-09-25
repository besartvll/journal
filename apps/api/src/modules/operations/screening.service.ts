import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@jms/database";
import { ROLE_KEYS, formatVersionId } from "@jms/shared";
import type { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { ManuscriptTransitionService } from "../workflow/manuscript-transition.service";
import {
  type RecordedEmail,
  WorkflowEventsService,
} from "../workflow/workflow-events.service";
import type { ScreeningDto } from "./screening.controller";

const anonymousCategories = [
  "ANONYMOUS_MANUSCRIPT",
  "ANONYMOUS_SUPPLEMENTARY",
] as const;

type CorrectionSourceVersion = Prisma.ManuscriptVersionGetPayload<{
  include: {
    files: true;
    versionFiles: { include: { manuscriptFile: true } };
  };
}>;

@Injectable()
export class ScreeningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: ManuscriptTransitionService,
    private readonly events: WorkflowEventsService,
  ) {}

  async get(manuscriptId: string, user: RequestUser) {
    await this.assertScope(manuscriptId, user);
    return this.prisma.editorialScreening.findMany({
      where: { manuscriptId },
      orderBy: { completedAt: "desc" },
    });
  }

  async save(dto: ScreeningDto, user: RequestUser) {
    const result = await this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.findFirst({
        where: this.scopeWhere(dto.manuscriptId, user),
        include: {
          currentVersion: {
            include: {
              files: { where: { active: true } },
              versionFiles: {
                include: { manuscriptFile: true },
              },
            },
          },
          authors: {
            include: {
              author: { select: { userId: true, email: true } },
            },
          },
        },
      });
      if (!manuscript?.currentVersion) {
        throw new NotFoundException("Manuscript not found");
      }
      if (!["SUBMITTED", "ADMINISTRATIVE_CHECK"].includes(manuscript.status)) {
        throw new ConflictException(
          `Screening is not available from ${manuscript.status}`,
        );
      }

      const recordedEmails: RecordedEmail[] = [];
      if (manuscript.status === "SUBMITTED") {
        const started = await this.transitions.apply(tx, {
          manuscriptId: manuscript.id,
          action: "START_SCREENING",
          actor: user,
          reason: "Editorial screening started.",
        });
        recordedEmails.push(...started.recordedEmails);
      }

      this.validateOutcome(dto);
      const screening = await tx.editorialScreening.create({
        data: {
          manuscriptId: manuscript.id,
          versionId: manuscript.currentVersion.id,
          screenedById: user.sub,
          completenessPassed: dto.completenessPassed,
          scopePassed: dto.scopePassed,
          anonymizationPassed: dto.anonymizationPassed,
          ethicsPassed: dto.ethicsPassed,
          conflictPassed: dto.conflictPassed,
          plagiarismPassed: dto.plagiarismPassed,
          filesPassed: dto.filesPassed,
          formattingPassed: dto.formattingPassed,
          plagiarismNotes: cleanOptional(dto.plagiarismNotes),
          outcome: dto.outcome,
          message: requireMessage(dto.message),
        },
      });

      if (dto.outcome === "PROCEED_TO_REVIEW") {
        await this.approveAnonymousFiles(
          tx,
          manuscript.id,
          manuscript.currentVersion.id,
          user,
        );
      }
      const authors = manuscript.authors.map(({ author }) => ({
        userId: author.userId ?? undefined,
        email: author.email,
        recipientType: "Author",
      }));

      const action =
        dto.outcome === "RETURN_FOR_CORRECTION"
          ? "RETURN_FOR_CORRECTION"
          : dto.outcome === "DESK_REJECT"
            ? "DESK_REJECT"
            : "PROCEED_TO_HANDLING_EDITOR";
      const transitioned = await this.transitions.apply(tx, {
        manuscriptId: manuscript.id,
        action,
        actor: user,
        reason: screening.message,
        title: `Screening outcome - ${manuscript.manuscriptId}`,
        recipients: dto.outcome === "PROCEED_TO_REVIEW" ? [] : authors,
        metadata: { screeningId: screening.id, outcome: dto.outcome },
      });
      recordedEmails.push(...transitioned.recordedEmails);

      let correctionVersionId: string | undefined;
      if (dto.outcome === "RETURN_FOR_CORRECTION") {
        correctionVersionId = await this.createCorrectionVersion(
          tx,
          {
            id: manuscript.id,
            manuscriptId: manuscript.manuscriptId,
            title: manuscript.title,
            abstract: manuscript.abstract,
          },
          manuscript.currentVersion,
          user,
        );
      }
      return { screening, correctionVersionId, recordedEmails };
    });
    await this.events.dispatch(result.recordedEmails);
    return {
      screening: result.screening,
      correctionVersionId: result.correctionVersionId,
    };
  }

  private validateOutcome(dto: ScreeningDto) {
    if (dto.outcome !== "PROCEED_TO_REVIEW") return;
    const checks = [
      dto.completenessPassed,
      dto.scopePassed,
      dto.anonymizationPassed,
      dto.ethicsPassed,
      dto.conflictPassed,
      dto.plagiarismPassed,
      dto.filesPassed,
      dto.formattingPassed,
    ];
    if (checks.some((passed) => !passed)) {
      throw new BadRequestException(
        "All screening checks must pass before proceeding to review",
      );
    }
  }

  private async approveAnonymousFiles(
    tx: Prisma.TransactionClient,
    manuscriptId: string,
    versionId: string,
    user: RequestUser,
  ) {
    const versionLinks = await tx.manuscriptVersionFile.findMany({
      where: {
        manuscriptVersionId: versionId,
      },
      select: {
        manuscriptFileId: true,
      },
    });

    let effectiveFileIds = versionLinks.map((link) => link.manuscriptFileId);

    if (!effectiveFileIds.length) {
      const directFiles = await tx.manuscriptFile.findMany({
        where: {
          manuscriptId,
          versionId,
          active: true,
          deletedAt: null,
        },
        select: {
          id: true,
        },
      });

      effectiveFileIds = directFiles.map((file) => file.id);
    }

    const result = await tx.manuscriptFile.updateMany({
      where: {
        id: { in: effectiveFileIds },
        manuscriptId,
        active: true,
        deletedAt: null,
        category: { in: [...anonymousCategories] },
        processingStatus: { in: ["UPLOADED", "PENDING_REVIEW"] },
      },
      data: {
        visibility: "REVIEWER_VISIBLE",
        processingStatus: "APPROVED",
        reviewerApprovedAt: new Date(),
        reviewerApprovedById: user.sub,
        metadataSanitizedAt: new Date(),
        metadataSanitizationNote:
          "Editorial screening confirmed anonymous content and sanitized metadata.",
      },
    });

    const required = await tx.manuscriptFile.count({
      where: {
        id: { in: effectiveFileIds },
        manuscriptId,
        active: true,
        deletedAt: null,
        category: "ANONYMOUS_MANUSCRIPT",
        processingStatus: "APPROVED",
        reviewerApprovedAt: { not: null },
      },
    });

    if (!required || !result.count) {
      throw new BadRequestException(
        "An uploaded anonymized manuscript must pass editorial file review",
      );
    }
  }


  private async createCorrectionVersion(
    tx: Prisma.TransactionClient,
    manuscript: {
      id: string;
      manuscriptId: string | null;
      title: string;
      abstract: string;
    },
    sourceVersion: CorrectionSourceVersion,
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
        submittedById: user.sub,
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
          file.processingStatus !== "PENDING_UPLOAD",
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
                file.processingStatus !== "PENDING_UPLOAD",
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
      data: { currentVersionId: version.id, updatedById: user.sub },
    });
    return version.id;
  }

  private async assertScope(manuscriptId: string, user: RequestUser) {
    const manuscript = await this.prisma.manuscript.findFirst({
      where: this.scopeWhere(manuscriptId, user),
      select: { id: true },
    });
    if (!manuscript) throw new NotFoundException("Manuscript not found");
  }

  private scopeWhere(manuscriptId: string, user: RequestUser) {
    return {
      id: manuscriptId,
      deletedAt: null,
      journalId:
        user.activeRoleKey === ROLE_KEYS.systemAdministrator ||
        !user.journalIds.length
          ? undefined
          : { in: user.journalIds },
    };
  }
}

function requireMessage(value: string) {
  const message = value.trim();
  if (!message)
    throw new BadRequestException("A screening message is required");
  return message;
}

function cleanOptional(value?: string) {
  const cleaned = value?.trim();
  return cleaned || undefined;
}
