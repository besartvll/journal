import { buildSubmissionAcknowledgement } from "../communications/submission-acknowledgement";
import {
  senderFor,
  SENDER_IDENTITIES,
} from "../communications/email-classification";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  PERMISSIONS,
  ROLE_KEYS,
  formatManuscriptId,
  formatVersionId,
  normalizeOrcid,
  type Phase2WorkflowAction,
  validateAuthorOrdering,
} from "@jms/shared";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { CommunicationsService } from "../communications/communications.service";
import { RequestUser } from "../../common/current-user.decorator";
import { PaginationDto } from "../../common/pagination.dto";
import { ManuscriptTransitionService } from "../workflow/manuscript-transition.service";
import { WorkflowEventsService } from "../workflow/workflow-events.service";
import {
  CreateDraftManuscriptDto,
  ManuscriptAuthorDto,
  StatusChangeDto,
  SubmitManuscriptDto,
  UpdateManuscriptDto,
} from "./dto";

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
    private readonly transitions: ManuscriptTransitionService,
    private readonly workflowEvents: WorkflowEventsService,
  ) {}

  async createDraft(dto: CreateDraftManuscriptDto, user: RequestUser) {
    const normalized = {
      ...dto,
      title: normalizeText(dto.title),
      shortTitle: normalizeOptionalText(dto.shortTitle),
      abstract: normalizeOptionalText(dto.abstract),
      keywords: normalizeStringArray(dto.keywords),
      jelCodes: normalizeJelCodeArray(dto.jelCodes ?? dto.jelClassifications),
    };

    const manuscriptId = await this.prisma.$transaction(async (tx) => {
      const { journal, articleType } = await this.assertJournalAndArticleType(
        tx,
        normalized.journalId,
        normalized.articleTypeId,
      );
      await this.assertJournalMembership(tx, user.sub, journal.id);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`manuscript:${journal.id}`}))`;
      const manuscriptId = await this.nextManuscriptId(
        tx,
        journal.id,
        journal.shortName,
      );
      const versionId = formatVersionId(manuscriptId, 1);
      const submittingAuthor = await this.findOrCreateAuthorForUser(
        tx,
        user.sub,
      );
      const now = new Date();

      const manuscript = await tx.manuscript.create({
        data: {
          journalId: journal.id,
          articleTypeId: articleType.id,
          manuscriptId,
          title: normalized.title,
          shortTitle: normalized.shortTitle,
          abstract: normalized.abstract ?? "",
          language: journal.defaultLanguage,
          status: "DRAFT",
          createdById: user.sub,
          updatedById: user.sub,
          authors: {
            create: {
              authorId: submittingAuthor.id,
              authorOrder: 1,
              authorRole: "Corresponding Author",
              affiliation: submittingAuthor.institution,
              isCorresponding: true,
              firstNameSnapshot: submittingAuthor.firstName,
              lastNameSnapshot: submittingAuthor.lastName,
              emailSnapshot: submittingAuthor.email,
              orcidSnapshot: submittingAuthor.orcid,
              institutionSnapshot: submittingAuthor.institution,
              academicTitleSnapshot: submittingAuthor.academicTitle,
              addressSnapshot: submittingAuthor.address,
              countrySnapshot: submittingAuthor.country,
            },
          },
        },
      });

      const version = await tx.manuscriptVersion.create({
        data: {
          manuscriptId: manuscript.id,
          versionNumber: 1,
          versionId,
          titleSnapshot: manuscript.title,
          abstractSnapshot: manuscript.abstract,
          status: "DRAFT",
          submittedAt: now,
          submittedById: user.sub,
          metadataSnapshot: {
            draft: true,
            keywords: normalized.keywords,
            jelCodes: normalized.jelCodes,
          },
        },
      });

      await tx.manuscript.update({
        where: { id: manuscript.id },
        data: {
          currentVersionId: version.id,
          correspondingAuthorId: submittingAuthor.id,
        },
      });
      await this.replaceKeywords(tx, manuscript.id, normalized.keywords);
      await this.replaceJelCodes(tx, manuscript.id, normalized.jelCodes);
      await tx.manuscriptStatusHistory.create({
        data: {
          manuscriptId: manuscript.id,
          versionId: version.id,
          previousStatus: null,
          newStatus: "DRAFT",
          changedById: user.sub,
          reason: "Draft created",
        },
      });
      await tx.auditLog.create({
        data: {
          userId: user.sub,
          action: "manuscript.draft_create",
          entityType: "Manuscript",
          entityId: manuscript.id,
          journalId: journal.id,
          newValues: { manuscriptId, versionId },
        },
      });
      return manuscript.id;
    });
    return this.findOne(manuscriptId, user);
  }

  async updateDraft(id: string, dto: UpdateManuscriptDto, user: RequestUser) {
    const manuscriptId = await this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.findUnique({
        where: { id },
        include: {
          currentVersion: true,
          authors: { include: { author: true } },
        },
      });
      if (!manuscript || manuscript.deletedAt)
        throw new NotFoundException("Manuscript not found");
      await this.assertCanEditDraft(tx, manuscript, user);
      if (dto.articleTypeId) {
        await this.assertJournalAndArticleType(
          tx,
          manuscript.journalId,
          dto.articleTypeId,
        );
      }

      const notes = mergeJsonObject(manuscript.notes, {
        coverLetter: normalizeOptionalText(dto.coverLetter),
        ethicalDeclarations: normalizeOptionalText(dto.ethicalDeclarations),
        fundingInformation: normalizeOptionalText(dto.fundingInformation),
        conflictOfInterest: normalizeOptionalText(dto.conflictOfInterest),
        dataAvailability: normalizeOptionalText(dto.dataAvailability),
        confirmation: dto.confirmation,
      });

      const updated = await tx.manuscript.update({
        where: { id },
        data: {
          articleTypeId: dto.articleTypeId,
          title: dto.title ? normalizeText(dto.title) : undefined,
          shortTitle:
            dto.shortTitle !== undefined
              ? normalizeOptionalText(dto.shortTitle)
              : undefined,
          abstract:
            dto.abstract !== undefined
              ? (normalizeOptionalText(dto.abstract) ?? "")
              : undefined,
          coverLetter:
            dto.coverLetter !== undefined
              ? normalizeOptionalText(dto.coverLetter)
              : undefined,
          fundingInformation:
            dto.fundingInformation !== undefined
              ? normalizeOptionalText(dto.fundingInformation)
              : undefined,
          conflictOfInterest:
            dto.conflictOfInterest !== undefined
              ? normalizeOptionalText(dto.conflictOfInterest)
              : undefined,
          ethicalDeclarations:
            dto.ethicalDeclarations !== undefined
              ? normalizeOptionalText(dto.ethicalDeclarations)
              : undefined,
          dataAvailability:
            dto.dataAvailability !== undefined
              ? normalizeOptionalText(dto.dataAvailability)
              : undefined,
          originalityConfirmed: dto.originalityConfirmed ?? dto.confirmation,
          notUnderReviewElsewhere:
            dto.notUnderReviewElsewhere ?? dto.confirmation,
          notes: JSON.stringify(notes),
          updatedById: user.sub,
        },
      });

      if (dto.keywords)
        await this.replaceKeywords(tx, id, normalizeStringArray(dto.keywords));
      const submittedJelCodes = dto.jelCodes ?? dto.jelClassifications;
      if (submittedJelCodes !== undefined)
        await this.replaceJelCodes(
          tx,
          id,
          normalizeJelCodeArray(submittedJelCodes),
        );
      if (dto.authors) await this.replaceAuthors(tx, id, dto.authors, false);
      if (manuscript.currentVersionId) {
        const metadataSnapshot: Record<string, unknown> = {
          ...asRecord(manuscript.currentVersion?.metadataSnapshot),
          declarations: notes,
        };
        if (dto.keywords)
          metadataSnapshot.keywords = normalizeStringArray(dto.keywords);
        if (submittedJelCodes !== undefined)
          metadataSnapshot.jelCodes = normalizeJelCodeArray(submittedJelCodes);
        await tx.manuscriptVersion.update({
          where: { id: manuscript.currentVersionId },
          data: {
            titleSnapshot: updated.title,
            abstractSnapshot: updated.abstract,
            metadataSnapshot: metadataSnapshot as Prisma.InputJsonObject,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          userId: user.sub,
          action: "manuscript.draft_update",
          entityType: "Manuscript",
          entityId: id,
          journalId: manuscript.journalId,
          newValues: dto as Prisma.InputJsonObject,
        },
      });
      return id;
    });
    return this.findOne(manuscriptId, user);
  }

  async submitFinal(id: string, user: RequestUser) {
    const result = await this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.findUnique({
        where: { id },
        include: {
          journal: true,
          currentVersion: {
            include: {
              versionFiles: {
                include: { manuscriptFile: true },
              },
            },
          },
          files: { where: { active: true } },
          authors: {
            include: { author: true },
            orderBy: { authorOrder: "asc" },
          },
          jelCodes: { include: { jelCode: true } },
        },
      });
      if (!manuscript || manuscript.deletedAt)
        throw new NotFoundException("Manuscript not found");
      await this.assertCanEditDraft(tx, manuscript, user);
      if (
        !["DRAFT", "RETURNED_FOR_TECHNICAL_CORRECTIONS"].includes(
          manuscript.status,
        )
      ) {
        throw new ConflictException(
          "Manuscript has already been submitted or cannot be submitted from its current status",
        );
      }
      this.validateFinalSubmission(manuscript);
      const now = new Date();
      await tx.manuscript.update({
        where: { id },
        data: {
          submissionDate: now,
          updatedById: user.sub,
        },
      });
      await tx.manuscriptVersion.update({
        where: { id: manuscript.currentVersionId! },
        data: {
          status: "SUBMITTED",
          lockedAt: now,
          submittedAt: now,
          submittedById: user.sub,
        },
      });
      const editorialRecipients = await tx.userRole.findMany({
        where: {
          active: true,
          OR: [{ journalId: manuscript.journalId }, { journalId: null }],
          role: {
            active: true,
            key: { in: [ROLE_KEYS.managingEditor, ROLE_KEYS.editorInChief] },
          },
          user: { active: true, deletedAt: null },
        },
        select: { userId: true, user: { select: { email: true } } },
      });
      const transition = await this.transitions.apply(tx, {
        manuscriptId: id,
        action: "SUBMIT_MANUSCRIPT",
        actor: user,
        reason: [
          "Thank you for submitting your manuscript to the Journal of Economy and its Applications (JEA).",
          "",
          "We confirm that the manuscript has been successfully received.",
          "",
          `Manuscript ID: ${manuscript.manuscriptId}`,
          `Title: ${manuscript.title}`,
          "",
          "The submission will now proceed to the initial editorial screening. The author will be notified by email regarding the next steps in the editorial process.",
          "",
          `Please use manuscript ID ${manuscript.manuscriptId} in any future correspondence regarding this submission.`,
          "",
          "Kind regards,",
          "Editorial Office",
          "Journal of Economy and its Applications (JEA)",
        ].join("\n"),
        title: `Submission received - ${manuscript.manuscriptId}`,
        recipients: [
          ...manuscript.authors.map((entry) => ({
            userId: entry.author.userId ?? undefined,
            email: entry.author.email,
            recipientType: "Author",
          })),
          ...editorialRecipients.map((entry) => ({
            userId: entry.userId,
            email: entry.user.email,
            recipientType: "Editor",
          })),
        ],
      });
      return { manuscriptId: id, recordedEmails: transition.recordedEmails };
    });
    await this.workflowEvents.dispatch(result.recordedEmails);
    return this.findOne(result.manuscriptId, user);
  }

  private async assertJournalAndArticleType(
    tx: Prisma.TransactionClient,
    journalId: string,
    articleTypeId: string,
  ) {
    const journal = await tx.journal.findFirst({
      where: { id: journalId, active: true, deletedAt: null },
    });
    if (!journal)
      throw new BadRequestException("Journal is invalid or inactive");
    const articleType = await tx.articleType.findFirst({
      where: { id: articleTypeId, journalId, active: true },
    });
    if (!articleType)
      throw new BadRequestException(
        "Article type is invalid for the selected journal",
      );
    return { journal, articleType };
  }

  private async assertJournalMembership(
    tx: Prisma.TransactionClient,
    userId: string,
    journalId: string,
  ) {
    const role = await tx.userRole.findFirst({
      where: {
        userId,
        active: true,
        OR: [{ journalId }, { journalId: null }],
        role: {
          active: true,
          permissions: {
            some: {
              permission: { key: PERMISSIONS.manuscriptsCreate },
            },
          },
        },
      },
    });
    if (!role)
      throw new ForbiddenException("User is not assigned to this journal");
  }

  private async nextManuscriptId(
    tx: Prisma.TransactionClient,
    journalId: string,
    shortName: string,
  ) {
    const year = new Date().getFullYear();
    for (
      let sequence = (await tx.manuscript.count({ where: { journalId } })) + 1;
      sequence < 10000;
      sequence++
    ) {
      const candidate = formatManuscriptId(year, shortName, sequence);
      const exists = await tx.manuscript.findFirst({
        where: { journalId, manuscriptId: candidate },
        select: { id: true },
      });
      if (!exists) return candidate;
    }
    throw new ConflictException(
      "No manuscript identifiers are available for this journal year",
    );
  }

  private async findOrCreateAuthorForUser(
    tx: Prisma.TransactionClient,
    userId: string,
  ) {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      include: { author: true },
    });
    if (user.author) return user.author;
    return tx.author.upsert({
      where: { email: user.email.toLowerCase() },
      update: {
        userId,
        firstName: user.firstName,
        lastName: user.lastName,
        fullName: user.fullName,
      },
      create: {
        userId,
        email: user.email.toLowerCase(),
        firstName: user.firstName,
        lastName: user.lastName,
        fullName: user.fullName,
        institution: user.institution,
        academicTitle: user.academicTitle,
        country: user.country,
      },
    });
  }

  private async assertCanEditDraft(
    tx: Prisma.TransactionClient,
    manuscript: {
      id: string;
      status: string;
      createdById: string | null;
      authors: Array<{ author: { userId: string | null } }>;
    },
    user: RequestUser,
  ) {
    const canUpdate = user.permissions.includes(
      PERMISSIONS.manuscriptsUpdateMetadata,
    );
    if (!canUpdate) throw new ForbiddenException("Insufficient permission");
    if (
      !["DRAFT", "RETURNED_FOR_TECHNICAL_CORRECTIONS"].includes(
        manuscript.status,
      )
    ) {
      throw new ConflictException(
        "Submitted or locked manuscripts cannot be edited as drafts",
      );
    }
    const canReadAll = user.permissions.includes(
      PERMISSIONS.manuscriptsReadAll,
    );
    const owns = manuscript.createdById === user.sub;
    if (!canReadAll && !owns)
      throw new ForbiddenException("You do not own this manuscript draft");
    const activeUser = await tx.user.findUnique({
      where: { id: user.sub },
      select: { active: true, deletedAt: true },
    });
    if (!activeUser?.active || activeUser.deletedAt)
      throw new ForbiddenException("Account is inactive");
  }

  private async replaceKeywords(
    tx: Prisma.TransactionClient,
    manuscriptId: string,
    keywords: string[],
  ) {
    await tx.manuscriptKeyword.deleteMany({ where: { manuscriptId } });
    for (const keyword of keywords) {
      const record = await tx.keyword.upsert({
        where: { value: keyword.toLowerCase() },
        update: {},
        create: { value: keyword.toLowerCase() },
      });
      await tx.manuscriptKeyword.create({
        data: { manuscriptId, keywordId: record.id },
      });
    }
  }

  private async replaceJelCodes(
    tx: Prisma.TransactionClient,
    manuscriptId: string,
    codes: string[],
    requireFinalCount = false,
  ) {
    const normalized = normalizeJelCodeArray(codes);
    const duplicates = normalized.filter(
      (code, index) => normalized.indexOf(code) !== index,
    );
    if (duplicates.length) {
      throw jelValidationError("Duplicate JEL codes are not allowed.");
    }
    if (normalized.length > 5) {
      throw jelValidationError("Select no more than five JEL codes.");
    }
    const records = await tx.jelCode.findMany({
      where: { code: { in: normalized } },
      select: { id: true, code: true, level: true },
    });
    const recordsByCode = new Map(
      records.map((record) => [record.code, record]),
    );
    const unknown = normalized.filter((code) => !recordsByCode.has(code));
    if (unknown.length) {
      throw jelValidationError(
        `Unknown or outdated JEL code${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}.`,
      );
    }
    const nonLeaf = records.filter((record) => record.level !== 3);
    if (nonLeaf.length) {
      throw jelValidationError(
        `Only level 3 JEL codes may be selected: ${nonLeaf.map((record) => record.code).join(", ")}.`,
      );
    }
    if (requireFinalCount && normalized.length < 2) {
      throw jelValidationError("Select at least two JEL codes.");
    }
    await tx.manuscriptJelCode.deleteMany({ where: { manuscriptId } });
    for (const code of normalized) {
      const record = recordsByCode.get(code)!;
      await tx.manuscriptJelCode.create({
        data: { manuscriptId, jelCodeId: record.id },
      });
    }
    return normalized;
  }

  private async replaceAuthors(
    tx: Prisma.TransactionClient,
    manuscriptId: string,
    authors: ManuscriptAuthorDto[],
    requireComplete: boolean,
  ) {
    if (requireComplete || authors.length) validateAuthorOrdering(authors);
    await tx.manuscriptAuthor.deleteMany({ where: { manuscriptId } });
    let correspondingAuthorId: string | undefined;
    for (const entry of authors) {
      const orcid = normalizeOptionalOrcid(entry.orcid);
      const firstName = normalizeText(entry.firstName);
      const lastName = normalizeText(entry.lastName);
      const email = entry.email.trim().toLowerCase();
      const institution = normalizeText(entry.institution);
      const academicTitle = normalizeOptionalText(entry.academicTitle);
      const address = normalizeOptionalText(entry.address);
      const country = normalizeText(entry.country);
      const author = await tx.author.upsert({
        where: { email },
        update: {},
        create: {
          firstName,
          lastName,
          fullName: `${firstName} ${lastName}`,
          email,
          institution,
          academicTitle,
          address,
          country,
          orcid,
        },
      });
      await tx.manuscriptAuthor.create({
        data: {
          manuscriptId,
          authorId: author.id,
          authorOrder: entry.authorOrder,
          authorRole: entry.role,
          affiliation: normalizeOptionalText(entry.institution),
          isCorresponding: entry.isCorresponding,
          contributionStatement: normalizeOptionalText(
            entry.contributionStatement,
          ),
          firstNameSnapshot: firstName,
          lastNameSnapshot: lastName,
          emailSnapshot: email,
          orcidSnapshot: orcid,
          institutionSnapshot: institution,
          academicTitleSnapshot: academicTitle,
          addressSnapshot: address,
          countrySnapshot: country,
        },
      });
      if (entry.isCorresponding) correspondingAuthorId = author.id;
    }
    await tx.manuscript.update({
      where: { id: manuscriptId },
      data: { correspondingAuthorId },
    });
  }

  private validateFinalSubmission(manuscript: {
    title: string;
    abstract: string;
    currentVersionId: string | null;
    ethicalDeclarations: string | null;
    conflictOfInterest: string | null;
    dataAvailability: string | null;
    originalityConfirmed: boolean;
    notUnderReviewElsewhere: boolean;
    authors: Array<{
      authorOrder: number;
      isCorresponding: boolean;
      emailSnapshot: string | null;
      author: { email: string };
    }>;
    jelCodes: Array<{ jelCode: { code: string; level: number } }>;
    currentVersion: {
      versionFiles: Array<{
        manuscriptFile: {
          id: string;
          category: string;
          active: boolean;
          deletedAt: Date | null;
          processingStatus: string;
        };
      }>;
    } | null;
    files: Array<{
      id: string;
      category: string;
      active: boolean;
      deletedAt: Date | null;
      versionId: string | null;
      processingStatus: string;
    }>;
  }) {
    const errors: Record<string, string[]> = {};
    if (!manuscript.title || manuscript.title.trim().length < 10)
      errors.title = ["Title must be at least 10 characters."];
    if (!manuscript.abstract || manuscript.abstract.trim().length < 100)
      errors.abstract = ["Abstract must be at least 100 characters."];
    if (!manuscript.currentVersionId)
      errors.version = ["Current version is missing."];
    const selectedJelCodes = manuscript.jelCodes.map((entry) => entry.jelCode);
    const uniqueJelCodes = new Set(selectedJelCodes.map((entry) => entry.code));
    if (selectedJelCodes.length < 2)
      errors.jelCodes = ["Select at least two JEL codes."];
    else if (selectedJelCodes.length > 5)
      errors.jelCodes = ["Select no more than five JEL codes."];
    else if (uniqueJelCodes.size !== selectedJelCodes.length)
      errors.jelCodes = ["Duplicate JEL codes are not allowed."];
    else if (selectedJelCodes.some((entry) => entry.level !== 3))
      errors.jelCodes = ["Only valid level 3 JEL codes may be selected."];
    try {
      validateAuthorOrdering(
        manuscript.authors.map((entry) => ({
          email: entry.emailSnapshot ?? entry.author.email,
          authorOrder: entry.authorOrder,
          isCorresponding: entry.isCorresponding,
        })),
      );
    } catch (error) {
      errors.authors = [
        error instanceof Error ? error.message : "Authors are invalid.",
      ];
    }
    const directCurrentFiles = manuscript.files.filter(
      (file) =>
        file.versionId === manuscript.currentVersionId &&
        file.active &&
        !file.deletedAt &&
        ["UPLOADED", "PENDING_REVIEW", "APPROVED"].includes(
          file.processingStatus,
        ),
    );
    const linkedCurrentFiles =
      manuscript.currentVersion?.versionFiles
        .map((link) => link.manuscriptFile)
        .filter(
          (file) =>
            file.active &&
            !file.deletedAt &&
            ["UPLOADED", "PENDING_REVIEW", "APPROVED"].includes(
              file.processingStatus,
            ),
        ) ?? [];
    const currentFiles = [
      ...new Map(
        [...linkedCurrentFiles, ...directCurrentFiles].map((file) => [
          file.id,
          file,
        ]),
      ).values(),
    ];
    if (!currentFiles.some((file) => file.category === "ANONYMOUS_MANUSCRIPT"))
      errors.anonymousManuscript = ["An anonymized manuscript is required."];
    if (!currentFiles.some((file) => file.category === "TITLE_PAGE"))
      errors.titlePage = ["A separate title page is required."];
    if (!manuscript.ethicalDeclarations?.trim())
      errors.ethicalDeclarations = ["Ethics declarations are required."];
    if (!manuscript.conflictOfInterest?.trim())
      errors.conflictOfInterest = ["Conflict of interest is required."];
    if (!manuscript.dataAvailability?.trim())
      errors.dataAvailability = ["Data availability is required."];
    if (!manuscript.originalityConfirmed)
      errors.originalityConfirmed = ["Originality must be confirmed."];
    if (!manuscript.notUnderReviewElsewhere)
      errors.notUnderReviewElsewhere = [
        "The manuscript must not be under review elsewhere.",
      ];
    if (Object.keys(errors).length) {
      throw new BadRequestException({
        message: "Please complete the highlighted fields before submitting.",
        errors,
      });
    }
  }

  async submit(dto: SubmitManuscriptDto, user: RequestUser) {
    validateAuthorOrdering(dto.authors);
    const normalizedJelCodes = normalizeJelCodeArray(dto.jelCodes);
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

    const result = await this.prisma.$transaction(async (tx) => {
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
        const orcid = normalizeOptionalOrcid(entry.orcid);
        const author = await tx.author.upsert({
          where: { email: entry.email.toLowerCase() },
          update: {},
          create: {
            firstName: entry.firstName,
            lastName: entry.lastName,
            fullName: `${entry.firstName} ${entry.lastName}`,
            email: entry.email.toLowerCase(),
            institution: entry.institution,
            academicTitle: normalizeOptionalText(entry.academicTitle),
            address: normalizeOptionalText(entry.address),
            country: entry.country,
            orcid,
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
              firstNameSnapshot: entry.firstName,
              lastNameSnapshot: entry.lastName,
              emailSnapshot: entry.email.toLowerCase(),
              orcidSnapshot: orcid,
              institutionSnapshot: entry.institution,
              academicTitleSnapshot: normalizeOptionalText(entry.academicTitle),
              addressSnapshot: normalizeOptionalText(entry.address),
              countrySnapshot: entry.country,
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
            jelCodes: normalizedJelCodes,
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
      await this.replaceJelCodes(tx, manuscript.id, normalizedJelCodes, true);

      await this.audit.log({
        userId: user.sub,
        action: "manuscript.submit",
        entityType: "Manuscript",
        entityId: manuscript.id,
        newValues: { manuscriptId, versionId },
      });

      const acknowledgement = buildSubmissionAcknowledgement({
        journal: { name: journal.name, shortName: journal.shortName },
        recipientName: corresponding?.author.fullName,
        manuscriptReference: manuscriptId,
        manuscriptTitle: dto.title,
      });
      const sender = senderFor(SENDER_IDENTITIES.editorialOffice);
      const toEmail = corresponding?.author.email ?? user.email;
      const ccEmails = manuscriptAuthors
        .filter((entry) => !entry.isCorresponding)
        .sort((a, b) => a.authorOrder - b.authorOrder)
        .map((entry) => entry.author.email);
      const idempotencyKey = `submission-acknowledgement:${manuscript.id}:${version.id}`;

      const communication = await tx.communicationLog.create({
        data: {
          manuscriptId: manuscript.id,
          versionId: version.id,
          toEmail,
          ccEmails,
          recipientType: "Authors",
          communicationType: "Submission Acknowledgement",
          emailCategory: "AUTHOR",
          senderIdentity: sender.identity,
          fromName: sender.name,
          fromEmail: sender.email,
          replyToEmail: sender.replyToEmail,
          subject: acknowledgement.subject,
          direction: "OUTGOING",
          deliveryStatus: "QUEUED",
          notes: "Submission acknowledgement recorded after final submission.",
        },
      });

      await tx.emailQueue.create({
        data: {
          idempotencyKey,
          toEmail,
          ccEmails,
          subject: acknowledgement.subject,
          emailCategory: "AUTHOR",
          senderIdentity: sender.identity,
          fromName: sender.name,
          fromEmail: sender.email,
          replyToEmail: sender.replyToEmail,
          htmlBody: acknowledgement.html,
          plainTextBody: acknowledgement.text,
        },
      });

      return {
        manuscriptId: manuscript.id,
        idempotencyKey,
        communicationLogId: communication.id,
      };
    });

    await this.communications.enqueueRecordedEmail(
      result.idempotencyKey,
      result.communicationLogId,
    );

    return this.findOne(result.manuscriptId, user);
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
    const canReadProduction = user.permissions.includes(
      PERMISSIONS.productionView,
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
            some: {
              reviewer: { userId: user.sub },
              active: true,
              ...(user.activeRoleKey === ROLE_KEYS.reviewer
                ? {
                    invitationResponse: "ACCEPTED" as const,
                    confidentialityAgreementAccepted: true,
                  }
                : {}),
            },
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
    if (!canReadAll && !canReadProduction) {
      andFilters.push({
        OR: accessFilters.length ? accessFilters : [{ id: EMPTY_UUID }],
      });
    }
    if (
      !user.roleKeys.includes("SYSTEM_ADMINISTRATOR") &&
      user.journalIds.length
    ) {
      andFilters.push({ journalId: { in: user.journalIds } });
    }
    if (canReadProduction && !canReadAll) {
      andFilters.push({
        status: {
          in: [
            "ACCEPTED",
            "IN_COPYEDITING",
            "PROOFS_SENT",
            "PROOF_CORRECTIONS_RECEIVED",
            "READY_FOR_PUBLICATION",
            "PUBLISHED",
          ] as never[],
        },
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
    return {
      items:
        user.activeRoleKey === ROLE_KEYS.reviewer
          ? items.map(redactManuscriptListForReviewer)
          : items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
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
        keywords: { include: { keyword: true } },
        jelCodes: { include: { jelCode: true } },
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
    const canReadAll =
      user.permissions.includes(PERMISSIONS.manuscriptsReadAll) &&
      (user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
        !user.journalIds.length ||
        user.journalIds.includes(manuscript.journalId));
    const canReadOwn =
      manuscript.createdById === user.sub ||
      manuscript.authors.some((entry) => entry.author.userId === user.sub);
    const assignedAsEditor = manuscript.editorAssignments.some(
      (entry) => entry.editorId === user.sub && entry.active,
    );
    const acceptedReviewerAssignment = manuscript.reviewerAssignments.some(
      (entry) =>
        entry.reviewer.userId === user.sub &&
        entry.active &&
        entry.invitationResponse === "ACCEPTED" &&
        entry.confidentialityAgreementAccepted,
    );
    const canReadAssigned =
      assignedAsEditor ||
      (user.activeRoleKey === ROLE_KEYS.reviewer && acceptedReviewerAssignment);
    const canReadProduction =
      user.permissions.includes(PERMISSIONS.productionView) &&
      [
        "ACCEPTED",
        "IN_COPYEDITING",
        "PROOFS_SENT",
        "PROOF_CORRECTIONS_RECEIVED",
        "READY_FOR_PUBLICATION",
        "PUBLISHED",
      ].includes(manuscript.status);
    if (!canReadAll && !canReadOwn && !canReadAssigned && !canReadProduction) {
      throw new NotFoundException("Manuscript not found");
    }
    if (
      user.activeRoleKey === ROLE_KEYS.reviewer &&
      acceptedReviewerAssignment &&
      manuscript.journal.reviewModel === "DOUBLE_BLIND"
    ) {
      return redactManuscriptForBlindReviewer(manuscript);
    }
    if (!canReadAll && canReadOwn) {
      return redactManuscriptForAuthor(manuscript);
    }
    return manuscript;
  }

  async changeStatus(id: string, dto: StatusChangeDto, user: RequestUser) {
    const action = statusAction(dto.newStatus);
    if (!action) {
      throw new BadRequestException(
        "Direct status changes are disabled; use an authorized workflow action",
      );
    }
    return this.transitions.execute({
      manuscriptId: id,
      action,
      actor: user,
      reason: dto.reason?.trim() || `Workflow action ${action}`,
      metadata: { internalNote: dto.internalNote },
    });
  }
}

export function redactManuscriptForBlindReviewer(
  manuscript: RedactableManuscript,
) {
  return {
    ...manuscript,
    authors: [],
    correspondingAuthorId: null,
    createdById: null,
    updatedById: null,
    communications: [],
    decisions: [],
    statusHistory: [],
    internalNotes: null,
    notes: null,
    coverLetter: null,
    fundingInformation: null,
    conflictOfInterest: null,
    ethicalDeclarations: null,
    dataAvailability: null,
    reviewerAssignments: [],
    currentVersion: redactVersion(manuscript.currentVersion),
    versions: Array.isArray(manuscript.versions)
      ? manuscript.versions.map(redactVersion)
      : [],
  };
}

function redactVersion(version: unknown) {
  if (!version || typeof version !== "object") return version;
  return { ...(version as Record<string, unknown>), metadataSnapshot: {} };
}

function redactManuscriptListForReviewer<
  T extends Record<string, unknown> & { currentVersion?: unknown },
>(manuscript: T) {
  return {
    ...manuscript,
    authors: [],
    correspondingAuthorId: null,
    createdById: null,
    updatedById: null,
    coverLetter: null,
    fundingInformation: null,
    conflictOfInterest: null,
    ethicalDeclarations: null,
    dataAvailability: null,
    notes: null,
    internalNotes: null,
    currentVersion: redactVersion(manuscript.currentVersion),
  };
}

function statusAction(status: string): Phase2WorkflowAction | undefined {
  const normalized = status.replaceAll(" ", "_").toUpperCase();
  const actions: Record<string, Phase2WorkflowAction> = {
    ADMINISTRATIVE_CHECK: "START_SCREENING",
    RETURNED_FOR_TECHNICAL_CORRECTIONS: "RETURN_FOR_CORRECTION",
    DESK_REJECTED: "DESK_REJECT",
    AWAITING_EDITOR_ASSIGNMENT: "PROCEED_TO_HANDLING_EDITOR",
    EDITOR_ASSIGNED: "ASSIGN_HANDLING_EDITOR",
    REVIEWER_SELECTION: "BEGIN_REVIEWER_SELECTION",
    REVIEWERS_INVITED: "SEND_REVIEWER_INVITATIONS",
    UNDER_REVIEW: "START_REVIEW",
    REVIEWS_COMPLETED: "COMPLETE_REVIEWS",
  };
  return actions[normalized];
}

function normalizeText(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function normalizeOptionalText(value?: string | null) {
  const normalized = value?.trim();
  return normalized ? normalized.replace(/\s+/g, " ") : undefined;
}

function normalizeStringArray(values?: string[]) {
  return [
    ...new Set((values ?? []).map((value) => value.trim()).filter(Boolean)),
  ];
}

function normalizeJelCodeArray(values?: string[]) {
  return (values ?? [])
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
}

function normalizeOptionalOrcid(value?: string | null) {
  try {
    return normalizeOrcid(value);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "ORCID is invalid.";
    throw new BadRequestException({
      message,
      errors: { orcid: [message] },
    });
  }
}

function jelValidationError(message: string) {
  return new BadRequestException({
    message,
    errors: { jelCodes: [message] },
  });
}

function parseNotes(notes?: string | null): Record<string, unknown> {
  if (!notes) return {};
  try {
    const parsed = JSON.parse(notes);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function mergeJsonObject(
  current: string | null,
  update: Record<string, unknown>,
) {
  const next = { ...parseNotes(current) };
  for (const [key, value] of Object.entries(update)) {
    if (value !== undefined) next[key] = value;
  }
  return next;
}

function asRecord(value: Prisma.JsonValue | null | undefined) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
