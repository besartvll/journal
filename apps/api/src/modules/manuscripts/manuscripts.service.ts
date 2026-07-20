import { BadRequestException, Injectable } from "@nestjs/common";
import {
  PERMISSIONS,
  canTransition,
  formatManuscriptId,
  formatVersionId,
  validateAuthorOrdering,
} from "@jms/shared";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { CommunicationsService } from "../communications/communications.service";
import { RequestUser } from "../../common/current-user.decorator";
import { PaginationDto } from "../../common/pagination.dto";
import { StatusChangeDto, SubmitManuscriptDto } from "./dto";

const statusToEnum = (status: string) =>
  status.replaceAll(" ", "_").replaceAll("-", "_").toUpperCase();

const enumToWorkflowLabel = (status: string) =>
  status
    .toLowerCase()
    .split("_")
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");

const EMPTY_UUID = "00000000-0000-0000-0000-000000000000";

type RedactableManuscript = {
  reviewerAssignments: unknown[];
  communications: Array<{ recipientType: string } & Record<string, unknown>>;
  decisions: Array<
    {
      includedReviewerComments: unknown;
      excludedConfidentialComments: boolean;
      notes: unknown;
    } & Record<string, unknown>
  >;
  internalNotes: unknown;
} & Record<string, unknown>;

export function redactManuscriptForAuthor(manuscript: RedactableManuscript) {
  return {
    ...manuscript,
    reviewerAssignments: [],
    communications: manuscript.communications.filter(
      (entry) => entry.recipientType === "Authors",
    ),
    decisions: manuscript.decisions.map((decision) => ({
      ...decision,
      includedReviewerComments: decision.excludedConfidentialComments
        ? null
        : decision.includedReviewerComments,
      notes: null,
    })),
    internalNotes: null,
  };
}

@Injectable()
export class ManuscriptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly communications: CommunicationsService,
  ) {}

  async submit(dto: SubmitManuscriptDto, user: RequestUser) {
    validateAuthorOrdering(dto.authors);
    const journal = await this.prisma.journal.findUniqueOrThrow({
      where: { id: dto.journalId },
    });
    const sequence =
      (await this.prisma.manuscript.count({
        where: { journalId: dto.journalId },
      })) + 1;
    const manuscriptId = formatManuscriptId(
      new Date().getFullYear(),
      journal.shortName,
      sequence,
    );
    const versionId = formatVersionId(manuscriptId, 1);

    return this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.create({
        data: {
          journalId: dto.journalId,
          articleTypeId: dto.articleTypeId,
          manuscriptId,
          submissionDate: new Date(),
          title: dto.title,
          shortTitle: dto.shortTitle,
          abstract: dto.abstract,
          language: dto.language,
          coverLetter: dto.coverLetter,
          notes: JSON.stringify({
            ethicalDeclarations: dto.ethicalDeclarations,
            fundingInformation: dto.fundingInformation,
            conflictOfInterest: dto.conflictOfInterest,
            dataAvailability: dto.dataAvailability,
          }),
          status: "SUBMITTED",
          createdById: user.sub,
        },
      });

      const manuscriptAuthors = [];
      for (const entry of dto.authors) {
        const author = await tx.author.upsert({
          where: { email: entry.email.toLowerCase() },
          update: {
            firstName: entry.firstName,
            lastName: entry.lastName,
            fullName: `${entry.firstName} ${entry.lastName}`,
            institution: entry.institution,
            country: entry.country,
          },
          create: {
            firstName: entry.firstName,
            lastName: entry.lastName,
            fullName: `${entry.firstName} ${entry.lastName}`,
            email: entry.email.toLowerCase(),
            institution: entry.institution,
            country: entry.country,
          },
        });
        manuscriptAuthors.push(
          await tx.manuscriptAuthor.create({
            data: {
              manuscriptId: manuscript.id,
              authorId: author.id,
              authorOrder: entry.authorOrder,
              authorRole: entry.role,
              affiliation: entry.institution,
              isCorresponding: entry.isCorresponding,
              contributionStatement: entry.contributionStatement,
            },
            include: { author: true },
          }),
        );
      }

      const version = await tx.manuscriptVersion.create({
        data: {
          manuscriptId: manuscript.id,
          versionNumber: 1,
          versionId,
          titleSnapshot: dto.title,
          abstractSnapshot: dto.abstract,
          status: "SUBMITTED",
          submittedAt: new Date(),
          submittedById: user.sub,
          lockedAt: new Date(),
          metadataSnapshot: {
            keywords: dto.keywords,
            jelCodes: dto.jelCodes,
            authors: manuscriptAuthors.map((row) => ({
              name: row.author.fullName,
              email: row.author.email,
              order: row.authorOrder,
              corresponding: row.isCorresponding,
            })),
          },
        },
      });

      const corresponding = manuscriptAuthors.find(
        (entry) => entry.isCorresponding,
      );
      await tx.manuscript.update({
        where: { id: manuscript.id },
        data: {
          currentVersionId: version.id,
          correspondingAuthorId: corresponding?.authorId,
        },
      });
      await tx.manuscriptStatusHistory.create({
        data: {
          manuscriptId: manuscript.id,
          versionId: version.id,
          previousStatus: "DRAFT",
          newStatus: "SUBMITTED",
          changedById: user.sub,
          reason: "Final submission",
        },
      });

      for (const keyword of dto.keywords) {
        const keywordRecord = await tx.keyword.upsert({
          where: { value: keyword.toLowerCase() },
          update: {},
          create: { value: keyword.toLowerCase() },
        });
        await tx.manuscriptKeyword.create({
          data: { manuscriptId: manuscript.id, keywordId: keywordRecord.id },
        });
      }

      await this.audit.log({
        userId: user.sub,
        action: "manuscript.submit",
        entityType: "Manuscript",
        entityId: manuscript.id,
        newValues: { manuscriptId, versionId },
      });

      await this.communications.logSystemEmail({
        manuscriptId: manuscript.id,
        versionId: version.id,
        toEmail: corresponding?.author.email ?? user.email,
        ccEmails: manuscriptAuthors
          .filter((entry) => !entry.isCorresponding)
          .sort((a, b) => a.authorOrder - b.authorOrder)
          .map((entry) => entry.author.email),
        recipientType: "Authors",
        communicationType: "Submission Acknowledgement",
        subject: `Submission Acknowledgement - ${manuscriptId}`,
        notes: "Automatic acknowledgement queued after final submission.",
      });

      return this.findOne(manuscript.id, user);
    });
  }

  async list(query: PaginationDto, user: RequestUser) {
    const skip = (query.page - 1) * query.pageSize;
    const canReadAll = user.permissions.includes(
      PERMISSIONS.manuscriptsReadAll,
    );
    const canReadOwn = user.permissions.includes(
      PERMISSIONS.manuscriptsReadOwn,
    );
    const canReadAssigned = user.permissions.includes(
      PERMISSIONS.manuscriptsReadAssigned,
    );
    const accessFilters = [];
    if (canReadOwn) {
      accessFilters.push(
        { createdById: user.sub },
        { authors: { some: { author: { userId: user.sub } } } },
      );
    }
    if (canReadAssigned) {
      accessFilters.push(
        { editorAssignments: { some: { editorId: user.sub, active: true } } },
        {
          reviewerAssignments: {
            some: { reviewer: { userId: user.sub }, active: true },
          },
        },
      );
    }
    const andFilters = [];
    if (query.search) {
      andFilters.push({
        OR: [
          {
            manuscriptId: {
              contains: query.search,
              mode: "insensitive" as const,
            },
          },
          {
            title: { contains: query.search, mode: "insensitive" as const },
          },
        ],
      });
    }
    if (!canReadAll) {
      andFilters.push({
        OR: accessFilters.length ? accessFilters : [{ id: EMPTY_UUID }],
      });
    }
    const where = {
      deletedAt: null,
      ...(andFilters.length ? { AND: andFilters } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.manuscript.findMany({
        where,
        skip,
        take: query.pageSize,
        orderBy: { updatedAt: "desc" },
        include: {
          articleType: true,
          currentVersion: true,
          authors: {
            include: { author: true },
            orderBy: { authorOrder: "asc" },
          },
        },
      }),
      this.prisma.manuscript.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  async findOne(id: string, user: RequestUser) {
    const manuscript = await this.prisma.manuscript.findUniqueOrThrow({
      where: { id },
      include: {
        journal: true,
        articleType: true,
        currentVersion: true,
        versions: { orderBy: { versionNumber: "desc" } },
        authors: { include: { author: true }, orderBy: { authorOrder: "asc" } },
        editorAssignments: {
          where: { active: true },
          select: { editorId: true, active: true },
        },
        reviewerAssignments: {
          include: { reviewer: true },
          orderBy: { createdAt: "desc" },
        },
        decisions: { orderBy: { decisionDate: "desc" } },
        communications: { orderBy: { communicationDate: "desc" } },
        statusHistory: { orderBy: { changedAt: "desc" } },
      },
    });
    const canReadAll = user.permissions.includes(
      PERMISSIONS.manuscriptsReadAll,
    );
    const canReadOwn =
      manuscript.createdById === user.sub ||
      manuscript.authors.some((entry) => entry.author.userId === user.sub);
    const canReadAssigned =
      manuscript.editorAssignments.some(
        (entry) => entry.editorId === user.sub && entry.active,
      ) ||
      manuscript.reviewerAssignments.some(
        (entry) => entry.reviewer.userId === user.sub && entry.active,
      );
    if (!canReadAll && !canReadOwn && !canReadAssigned) {
      throw new BadRequestException(
        "You do not have access to this manuscript",
      );
    }
    if (!canReadAll && canReadOwn) {
      return redactManuscriptForAuthor(manuscript);
    }
    return manuscript;
  }

  async changeStatus(id: string, dto: StatusChangeDto, user: RequestUser) {
    const manuscript = await this.prisma.manuscript.findUniqueOrThrow({
      where: { id },
    });
    const newStatus = statusToEnum(dto.newStatus);
    if (
      !canTransition(
        enumToWorkflowLabel(manuscript.status) as never,
        dto.newStatus as never,
      )
    ) {
      throw new BadRequestException(
        `Invalid transition from ${manuscript.status} to ${newStatus}`,
      );
    }
    const updated = await this.prisma.manuscript.update({
      where: { id },
      data: { status: newStatus as never, updatedById: user.sub },
    });
    await this.prisma.manuscriptStatusHistory.create({
      data: {
        manuscriptId: id,
        versionId: manuscript.currentVersionId,
        previousStatus: manuscript.status,
        newStatus: newStatus as never,
        changedById: user.sub,
        reason: dto.reason,
        internalNote: dto.internalNote,
      },
    });
    await this.audit.log({
      userId: user.sub,
      action: "manuscript.status_change",
      entityType: "Manuscript",
      entityId: id,
      previousValues: { status: manuscript.status },
      newValues: { status: newStatus },
    });
    return updated;
  }
}
