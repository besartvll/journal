import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@jms/database";
import type { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { ManuscriptTransitionService } from "../workflow/manuscript-transition.service";
import { WorkflowEventsService } from "../workflow/workflow-events.service";
import { createHash, randomUUID } from "node:crypto";
import { StorageService } from "../../storage/storage.service";
import {
  ProductionDocumentService,
  type ProductionPackageSnapshot,
} from "./production-document.service";

@Injectable()
export class ProductionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: ManuscriptTransitionService,
    private readonly events: WorkflowEventsService,
    private readonly productionDocuments: ProductionDocumentService,
    private readonly storage: StorageService,
  ) {}

  async startProduction(manuscriptId: string, user: RequestUser) {
    const result = await this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.findFirst({
        where: {
          id: manuscriptId,
          deletedAt: null,
          journalId:
            user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
            !user.journalIds.length
              ? undefined
              : { in: user.journalIds },
          status: "ACCEPTED",
        },
        include: {
          authors: {
            include: {
              author: true,
            },
            orderBy: {
              authorOrder: "asc",
            },
          },
          keywords: {
            include: {
              keyword: true,
            },
          },
          jelCodes: {
            include: {
              jelCode: true,
            },
          },
        },
      });

      if (!manuscript) {
        throw new NotFoundException("Accepted manuscript not found");
      }

      if (!manuscript.currentVersionId) {
        throw new ConflictException(
          "Accepted manuscript does not have a current version",
        );
      }

      const acceptDecision = await tx.editorialDecision.findFirst({
        where: {
          manuscriptId: manuscript.id,
          decisionType: "ACCEPT",
        },
        orderBy: {
          decisionDate: "desc",
        },
        include: {
          version: {
            include: {
              versionFiles: {
                include: {
                  manuscriptFile: true,
                },
              },
              files: true,
            },
          },
        },
      });

      if (!acceptDecision) {
        throw new ConflictException(
          "An ACCEPT editorial decision is required before production can start",
        );
      }

      if (acceptDecision.versionId !== manuscript.currentVersionId) {
        throw new ConflictException(
          "The accepted decision version does not match the current manuscript version",
        );
      }

      const decisionVersion = acceptDecision.version;

      const linkedFiles = decisionVersion.versionFiles
        .map((link) => ({
          file: link.manuscriptFile,
          inherited: link.inherited,
        }))
        .filter(
          ({ file }) =>
            file.active &&
            !file.deletedAt &&
            ["UPLOADED", "APPROVED"].includes(file.processingStatus),
        );

      const linkedIds = new Set(
        linkedFiles.map(({ file }) => file.id),
      );

      const directFiles = decisionVersion.files
        .filter(
          (file) =>
            !linkedIds.has(file.id) &&
            file.active &&
            !file.deletedAt &&
            ["UPLOADED", "APPROVED"].includes(file.processingStatus),
        )
        .map((file) => ({
          file,
          inherited: false,
        }));

      const effectiveFiles = [
        ...linkedFiles,
        ...directFiles,
      ];

      const productionSource =
        effectiveFiles.find(
          ({ file, inherited }) =>
            file.category === "CLEAN_REVISION" &&
            !inherited,
        )?.file ??
        effectiveFiles.find(
          ({ file, inherited }) =>
            file.category === "REVISED_MANUSCRIPT" &&
            !inherited,
        )?.file ??
        effectiveFiles.find(
            ({ file, inherited }) =>
              file.category === "ORIGINAL_MANUSCRIPT" &&
              !inherited,
          )?.file ??
          effectiveFiles.find(
            ({ file, inherited }) =>
              file.category === "ANONYMOUS_MANUSCRIPT" &&
              !inherited,
          )?.file;

      if (!productionSource) {
        throw new ConflictException(
          "No eligible production source file was found in the accepted manuscript version",
        );
      }

      const existing =
        await tx.productionRecord.findUnique({
          where: {
            manuscriptId: manuscript.id,
          },
        });

      if (existing) {
        throw new ConflictException(
          "Production has already been initialized for this manuscript",
        );
      }

      const metadataSnapshot =
        decisionVersion.metadataSnapshot &&
        typeof decisionVersion.metadataSnapshot ===
          "object" &&
        !Array.isArray(
          decisionVersion.metadataSnapshot,
        )
          ? (decisionVersion.metadataSnapshot as Record<
              string,
              unknown
            >)
          : {};

      const snapshotKeywords = Array.isArray(
        metadataSnapshot.keywords,
      )
        ? metadataSnapshot.keywords
            .filter(
              (value): value is string =>
                typeof value === "string",
            )
            .map((value) => value.trim())
            .filter(Boolean)
        : [];

      const keywords =
        snapshotKeywords.length > 0
          ? snapshotKeywords
          : manuscript.keywords.map(
              (entry) => entry.keyword.value,
            );

      const authors = manuscript.authors.map(
        (entry) => {
          const firstName =
            entry.firstNameSnapshot?.trim() ||
            entry.author.firstName;

          const lastName =
            entry.lastNameSnapshot?.trim() ||
            entry.author.lastName;

          return {
            authorOrder: entry.authorOrder,
            authorRole: entry.authorRole,
            isCorresponding:
              entry.isCorresponding,
            firstName,
            lastName,
            fullName: [firstName, lastName]
              .filter(Boolean)
              .join(" "),
            email:
              entry.emailSnapshot?.trim() ||
              entry.author.email,
            affiliation:
              entry.affiliation?.trim() ||
              entry.institutionSnapshot?.trim() ||
              entry.author.institution ||
              null,
            institution:
              entry.institutionSnapshot?.trim() ||
              entry.author.institution ||
              null,
            academicTitle:
              entry.academicTitleSnapshot?.trim() ||
              entry.author.academicTitle ||
              null,
            address:
              entry.addressSnapshot?.trim() ||
              entry.author.address ||
              null,
            country:
              entry.countrySnapshot?.trim() ||
              entry.author.country ||
              null,
            orcid:
              entry.orcidSnapshot?.trim() ||
              entry.author.orcid ||
              null,
            contributionStatement:
              entry.contributionStatement?.trim() ||
              null,
          };
        },
      );

      const correspondingAuthor =
        authors.find(
          (author) => author.isCorresponding,
        ) ?? null;

      const reviewRoundCount =
        await tx.reviewRound.count({
          where: {
            manuscriptId: manuscript.id,
            status: {
              not: "CANCELLED",
            },
          },
        });

      const productionPackageSnapshot = {
        schemaVersion: 1,
        frozenAt: new Date().toISOString(),

        manuscript: {
          id: manuscript.id,
          manuscriptId:
            manuscript.manuscriptId,
          acceptedVersionId:
            decisionVersion.id,
          acceptedVersionCode:
            decisionVersion.versionId,
          acceptedVersionNumber:
            decisionVersion.versionNumber,
          title:
            decisionVersion.titleSnapshot,
          abstract:
            decisionVersion.abstractSnapshot,
          keywords,
          jelClassification:
            manuscript.jelCodes
              .map((entry) => ({
                code: entry.jelCode.code,
                label: entry.jelCode.label,
              }))
              .sort((a, b) =>
                a.code.localeCompare(b.code),
              ),
        },

        authors,
        correspondingAuthor,

        declarations: {
          ethicalDeclarations:
            manuscript.ethicalDeclarations?.trim() ||
            null,
          fundingInformation:
            manuscript.fundingInformation?.trim() ||
            null,
          conflictOfInterest:
            manuscript.conflictOfInterest?.trim() ||
            null,
          dataAvailability:
            manuscript.dataAvailability?.trim() ||
            null,
          originalityConfirmed:
            manuscript.originalityConfirmed,
          notUnderReviewElsewhere:
            manuscript.notUnderReviewElsewhere,
        },

        timeline: {
          originalSubmissionDate:
            manuscript.submissionDate?.toISOString() ??
            null,
          reviewRoundCount,
          acceptanceDate:
            acceptDecision.decisionDate.toISOString(),
          publicationDate:
            manuscript.publicationDate?.toISOString() ??
            null,
        },

        productionSource: {
          id: productionSource.id,
          category:
            productionSource.category,
          originalFilename:
            productionSource.originalFilename,
          mimeType:
            productionSource.mimeType,
          sizeBytes:
            productionSource.sizeBytes.toString(),
          checksum:
            productionSource.checksum,
          storagePath:
            productionSource.storagePath,
          acceptedVersionId:
            decisionVersion.id,
          acceptedVersionCode:
            decisionVersion.versionId,
        },

        acceptanceDecision: {
          id: acceptDecision.id,
          decisionDate:
            acceptDecision.decisionDate.toISOString(),
          decisionType:
            acceptDecision.decisionType,
        },
      };

      const productionRecord =
        await tx.productionRecord.create({
          data: {
            manuscriptId: manuscript.id,
            status: "COPYEDITING",
            acceptedSourceFileId:
              productionSource.id,
            productionPackageSnapshot:
              productionPackageSnapshot as Prisma.InputJsonValue,
            copyeditingStartedAt: new Date(),
          },
        });

      const transitioned =
        await this.transitions.apply(tx, {
          manuscriptId: manuscript.id,
          action: "START_COPYEDITING",
          actor: user,
          reason:
            "Production and copyediting started for the accepted manuscript.",
          metadata: {
            productionRecordId:
              productionRecord.id,
            acceptedSourceFileId:
              productionSource.id,
            acceptedVersionId:
              decisionVersion.id,
            acceptedVersionCode:
              decisionVersion.versionId,
          },
        });

      return {
        productionRecord,
        productionPackageSnapshot,
        recordedEmails:
          transitioned.recordedEmails,
      };
    });

    await this.events.dispatch(
      result.recordedEmails,
    );

    return {
      ...result.productionRecord,
      productionPackageSnapshot:
        result.productionPackageSnapshot,
    };
  }

  async getAuthorProof(
    manuscriptId: string,
    user: RequestUser,
  ) {
    const production =
      await this.prisma.productionRecord.findFirst({
        where: {
          manuscriptId,
          proofsSentAt: {
            not: null,
          },
          proofFileId: {
            not: null,
          },
          manuscript: {
            deletedAt: null,
            status: {
              in: [
                "PROOFS_SENT",
                "PROOF_CORRECTIONS_RECEIVED",
                "READY_FOR_PUBLICATION",
                "PUBLISHED",
              ],
            },
            OR: [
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
            ],
          },
        },
        select: {
          id: true,
          manuscriptId: true,
          proofFileId: true,
          authorAnnotatedProofFileId: true,
          proofsSentAt: true,
          authorProofStatus: true,
          authorProofRespondedAt: true,
          authorProofApprovedAt: true,
          authorCorrectionNotes: true,
          correctionsAt: true,
          readyForPublicationAt: true,
          publishedAt: true,
          manuscript: {
            select: {
              createdById: true,
            },
          },
          proofFile: {
            select: {
              id: true,
              originalFilename: true,
              mimeType: true,
              sizeBytes: true,
              category: true,
              processingStatus: true,
              active: true,
              deletedAt: true,
            },
          },
          authorAnnotatedProofFile: {
            select: {
              id: true,
              originalFilename: true,
              mimeType: true,
              sizeBytes: true,
              category: true,
              processingStatus: true,
              active: true,
              deletedAt: true,
            },
          },
        },
      });

    if (
      !production ||
      !production.proofFile ||
      !production.proofFile.active ||
      production.proofFile.deletedAt ||
      production.proofFile.processingStatus !== "UPLOADED" ||
      production.proofFile.category !== "PROOF"
    ) {
      throw new NotFoundException(
        "No author proof is currently available for this manuscript.",
      );
    }

    return {
      productionRecordId: production.id,
      manuscriptId: production.manuscriptId,
      proofFileId: production.proofFileId,
      authorAnnotatedProofFileId:
        production.authorAnnotatedProofFileId,
      authorAnnotatedProofFile:
        production.authorAnnotatedProofFile &&
        production.authorAnnotatedProofFile.active &&
        !production.authorAnnotatedProofFile.deletedAt &&
        production.authorAnnotatedProofFile.processingStatus ===
          "UPLOADED" &&
        production.authorAnnotatedProofFile.category ===
          "AUTHOR_ANNOTATED_PROOF"
          ? {
              id: production.authorAnnotatedProofFile.id,
              originalFilename:
                production.authorAnnotatedProofFile.originalFilename,
              mimeType:
                production.authorAnnotatedProofFile.mimeType,
              sizeBytes: Number(
                production.authorAnnotatedProofFile.sizeBytes,
              ),
              category:
                production.authorAnnotatedProofFile.category,
            }
          : null,
      proofsSentAt: production.proofsSentAt,
      authorProofStatus: production.authorProofStatus,
      authorProofRespondedAt:
        production.authorProofRespondedAt,
      authorProofApprovedAt:
        production.authorProofApprovedAt,
      authorCorrectionNotes:
        production.authorCorrectionNotes,
      correctionsAt: production.correctionsAt,
      readyForPublicationAt:
        production.readyForPublicationAt,
      publishedAt: production.publishedAt,
      canRespond:
        production.manuscript.createdById === user.sub &&
        production.authorProofStatus === "AWAITING_AUTHOR",
      proof: {
        id: production.proofFile.id,
        originalFilename:
          production.proofFile.originalFilename,
        mimeType: production.proofFile.mimeType,
        sizeBytes: Number(
          production.proofFile.sizeBytes,
        ),
      },
    };
  }
  async sendProofs(
    manuscriptId: string,
    user: RequestUser,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const production = await tx.productionRecord.findFirst({
        where: {
          manuscriptId,
          status: "PROOFS",
          manuscript: {
            deletedAt: null,
            status: {
              in: [
                "IN_COPYEDITING",
                "PROOF_CORRECTIONS_RECEIVED",
              ],
            },
            journalId:
              user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
              !user.journalIds.length
                ? undefined
                : { in: user.journalIds },
          },
        },
        include: {
          proofFile: true,
          manuscript: {
            select: {
              id: true,
              manuscriptId: true,
              title: true,
              status: true,
              journalId: true,
              currentVersionId: true,
              journal: {
                select: {
                  name: true,
                  shortName: true,
                  publisher: true,
                },
              },
              authors: {
                orderBy: {
                  authorOrder: "asc",
                },
                select: {
                  author: {
                    select: {
                      userId: true,
                      email: true,
                      fullName: true,
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (!production) {
        throw new NotFoundException(
          "The manuscript is not ready for proof dispatch.",
        );
      }

      if (
        !production.proofFileId ||
        !production.proofFile ||
        !production.proofFile.active ||
        production.proofFile.deletedAt ||
        production.proofFile.processingStatus !== "UPLOADED" ||
        production.proofFile.category !== "PROOF"
      ) {
        throw new ConflictException(
          "A finalized proof PDF is required before proofs can be sent to the author.",
        );
      }

      if (
        !production.manuscript.currentVersionId ||
        production.proofFile.versionId !==
          production.manuscript.currentVersionId
      ) {
        throw new ConflictException(
          "The finalized proof does not belong to the accepted manuscript version currently in production.",
        );
      }

      const doiEnabledSetting = await tx.journalSetting.findFirst({
        where: {
          journalId: production.manuscript.journalId,
          key: "doi.enabled",
        },
        select: {
          value: true,
        },
      });

      const doiAllocationEnabled = doiEnabledSetting?.value === true;

      if (doiAllocationEnabled && !production.doi) {
        throw new ConflictException(
          "A DOI must be allocated before the proof can be sent for Author Review.",
        );
      }


      if (
        production.proofsSentAt ||
        production.authorProofStatus !== "NOT_SENT"
      ) {
        throw new ConflictException(
          "The proof has already been sent to the author.",
        );
      }

      const managingEditorAssignment =
        await tx.userRole.findFirst({
          where: {
            journalId: production.manuscript.journalId,
            active: true,
            role: {
              key: "MANAGING_EDITOR",
              active: true,
            },
            user: {
              active: true,
              deletedAt: null,
            },
          },
          include: {
            user: {
              select: {
                fullName: true,
                academicTitle: true,
              },
            },
          },
          orderBy: [
            {
              primary: "desc",
            },
            {
              createdAt: "desc",
            },
          ],
        });

      if (!managingEditorAssignment) {
        throw new BadRequestException(
          "No active Managing Editor is assigned to this journal",
        );
      }

      const sentAt = new Date();

      const updated = await tx.productionRecord.updateMany({
        where: {
          id: production.id,
          manuscriptId,
          status: "PROOFS",
          proofFileId: production.proofFileId,
          proofsSentAt: null,
          authorProofStatus: "NOT_SENT",
        },
        data: {
          proofsSentAt: sentAt,
          authorProofStatus: "AWAITING_AUTHOR",
        },
      });

      if (updated.count !== 1) {
        throw new ConflictException(
          "The proof could not be sent because the production state changed.",
        );
      }

      const correctedProof =
        production.manuscript.status ===
        "PROOF_CORRECTIONS_RECEIVED";

      const journalName =
        production.manuscript.journal.shortName.trim() &&
        !production.manuscript.journal.name
          .toLowerCase()
          .includes(
            `(${production.manuscript.journal.shortName
              .trim()
              .toLowerCase()})`,
          )
          ? `${production.manuscript.journal.name} (${production.manuscript.journal.shortName.trim()})`
          : production.manuscript.journal.name;

      const managingEditorName = [
        managingEditorAssignment.user.academicTitle?.trim(),
        managingEditorAssignment.user.fullName.trim(),
      ]
        .filter(Boolean)
        .join(" ");

      const emailTitle = correctedProof
        ? `Corrected Proof Available for Author Review - ${production.manuscript.manuscriptId}`
        : `Proof Available for Author Review - ${production.manuscript.manuscriptId}`;

      const emailBody = [
        "Dear Author(s),",
        "",
        correctedProof
          ? "A corrected production proof of your manuscript is now available for your review."
          : "The production proof of your manuscript is now available for your review.",
        "",
        `Manuscript ID: ${production.manuscript.manuscriptId}`,
        `Title: ${production.manuscript.title}`,
        "",
        "Please access your Author workspace and carefully review the proof.",
        "",
        "You may either approve the proof for publication or request production corrections. If corrections are required, you may provide correction notes, upload an annotated PDF, or both.",
        "",
        "At this stage, corrections should normally be limited to production-related issues rather than substantive changes to the manuscript.",
        "",
        "Kind regards,",
        managingEditorName,
        "Managing Editor",
        journalName,
        ...(production.manuscript.journal.publisher?.trim()
          ? [production.manuscript.journal.publisher.trim()]
          : []),
      ].join("\n");

      const transitioned = await this.transitions.apply(tx, {
        manuscriptId,
        action: "SEND_PROOFS",
        actor: user,
        title: emailTitle,
        reason: emailBody,
        recipients: production.manuscript.authors.map(
          (entry) => ({
            userId: entry.author.userId ?? undefined,
            email: entry.author.email,
            recipientType: "Author",
          }),
        ),
        metadata: {
          productionRecordId: production.id,
          proofFileId: production.proofFileId,
          proofsSentAt: sentAt.toISOString(),
          correctedProof,
        },
      });

      return {
        productionRecordId: production.id,
        proofFileId: production.proofFileId,
        proofsSentAt: sentAt,
        authorProofStatus: "AWAITING_AUTHOR" as const,
        recordedEmails: transitioned.recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);

    return {
      productionRecordId: result.productionRecordId,
      proofFileId: result.proofFileId,
      proofsSentAt: result.proofsSentAt,
      authorProofStatus: result.authorProofStatus,
    };
  }
  async authorProofResponse(
    manuscriptId: string,
    dto: {
      response: "APPROVE" | "REQUEST_CORRECTIONS";
      correctionNotes?: string;
    },
    user: RequestUser,
  ) {
    const correctionNotes = dto.correctionNotes?.trim() || null;
const result = await this.prisma.$transaction(async (tx) => {
      const production = await tx.productionRecord.findFirst({
        where: {
          manuscriptId,
          status: "PROOFS",
          authorProofStatus: "AWAITING_AUTHOR",
          manuscript: {
            deletedAt: null,
            status: "PROOFS_SENT",
            createdById: user.sub,
          },
        },
        include: {
          proofFile: true,
          authorAnnotatedProofFile: true,
          manuscript: {
            select: {
              id: true,
              currentVersionId: true,
            },
          },
        },
      });

      if (!production) {
        throw new NotFoundException(
          "The proof is not available for your response.",
        );
      }

      if (
        !production.proofFileId ||
        !production.proofFile ||
        !production.proofFile.active ||
        production.proofFile.deletedAt ||
        production.proofFile.processingStatus !== "UPLOADED" ||
        production.proofFile.category !== "PROOF"
      ) {
        throw new ConflictException(
          "The proof file is no longer available for author review.",
        );
      }

      const hasAnnotatedProof =
        Boolean(production.authorAnnotatedProofFileId) &&
        Boolean(production.authorAnnotatedProofFile) &&
        production.authorAnnotatedProofFile?.active === true &&
        !production.authorAnnotatedProofFile?.deletedAt &&
        production.authorAnnotatedProofFile?.processingStatus ===
          "UPLOADED" &&
        production.authorAnnotatedProofFile?.category ===
          "AUTHOR_ANNOTATED_PROOF";

      if (
        dto.response === "REQUEST_CORRECTIONS" &&
        !correctionNotes &&
        !hasAnnotatedProof
      ) {
        throw new BadRequestException(
          "Please provide correction notes, upload an annotated proof PDF, or provide both before requesting corrections.",
        );
      }

      const respondedAt = new Date();

      if (dto.response === "APPROVE") {
        const updated = await tx.productionRecord.updateMany({
          where: {
            id: production.id,
            manuscriptId,
            status: "PROOFS",
            authorProofStatus: "AWAITING_AUTHOR",
            authorProofRespondedAt: null,
          },
          data: {
            authorProofStatus: "APPROVED",
            authorProofRespondedAt: respondedAt,
            authorProofApprovedAt: respondedAt,
            authorCorrectionNotes: null,
          },
        });

        if (updated.count !== 1) {
          throw new ConflictException(
            "The proof response could not be recorded because the production state changed.",
          );
        }

        return {
          productionRecordId: production.id,
          response: "APPROVE" as const,
          authorProofStatus: "APPROVED" as const,
          respondedAt,
          recordedEmails: [],
        };
      }

      const updated = await tx.productionRecord.updateMany({
        where: {
          id: production.id,
          manuscriptId,
          status: "PROOFS",
          authorProofStatus: "AWAITING_AUTHOR",
          authorProofRespondedAt: null,
        },
        data: {
          status: "CORRECTIONS_RECEIVED",
          authorProofStatus: "CORRECTIONS_REQUESTED",
          authorProofRespondedAt: respondedAt,
          authorCorrectionNotes: correctionNotes,
          correctionsAt: respondedAt,
        },
      });

      if (updated.count !== 1) {
        throw new ConflictException(
          "The proof corrections could not be recorded because the production state changed.",
        );
      }

      const transitioned = await this.transitions.apply(tx, {
        manuscriptId,
        action: "RECEIVE_PROOF_CORRECTIONS",
        actor: user,
        reason:
          "The submitting author requested corrections to the production proof.",
        metadata: {
          productionRecordId: production.id,
          proofFileId: production.proofFileId,
          authorAnnotatedProofFileId:
            production.authorAnnotatedProofFileId,
          correctionNotes,
          respondedAt: respondedAt.toISOString(),
        },
      });

      return {
        productionRecordId: production.id,
        response: "REQUEST_CORRECTIONS" as const,
        authorProofStatus: "CORRECTIONS_REQUESTED" as const,
        respondedAt,
        recordedEmails: transitioned.recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);

    return {
      productionRecordId: result.productionRecordId,
      response: result.response,
      authorProofStatus: result.authorProofStatus,
      respondedAt: result.respondedAt,
    };
  }
  async markReadyForPublication(
    manuscriptId: string,
    user: RequestUser,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const production = await tx.productionRecord.findFirst({
        where: {
          manuscriptId,
          status: "PROOFS",
          authorProofStatus: "APPROVED",
          manuscript: {
            deletedAt: null,
            status: "PROOFS_SENT",
            journalId:
              user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
              !user.journalIds.length
                ? undefined
                : { in: user.journalIds },
          },
        },
        include: {
          proofFile: true,
          manuscript: {
            select: {
              id: true,
              currentVersionId: true,
            },
          },
        },
      });

      if (!production) {
        throw new NotFoundException(
          "The manuscript is not ready for final publication approval.",
        );
      }

      if (
        !production.authorProofApprovedAt ||
        !production.proofFileId ||
        !production.proofFile ||
        !production.proofFile.active ||
        production.proofFile.deletedAt ||
        production.proofFile.processingStatus !== "UPLOADED" ||
        production.proofFile.category !== "PROOF"
      ) {
        throw new ConflictException(
          "An author-approved finalized proof is required before the manuscript can be marked ready for publication.",
        );
      }

      if (
        !production.manuscript.currentVersionId ||
        production.proofFile.versionId !==
          production.manuscript.currentVersionId
      ) {
        throw new ConflictException(
          "The approved proof does not belong to the manuscript version currently in production.",
        );
      }

      const readyAt = new Date();

      const updated = await tx.productionRecord.updateMany({
        where: {
          id: production.id,
          manuscriptId,
          status: "PROOFS",
          authorProofStatus: "APPROVED",
          proofFileId: production.proofFileId,
          readyForPublicationAt: null,
        },
        data: {
          status: "READY",
          finalApprovedProofFileId: production.proofFileId,
          readyForPublicationAt: readyAt,
        },
      });

      if (updated.count !== 1) {
        throw new ConflictException(
          "The manuscript could not be marked ready because the production state changed.",
        );
      }

      const transitioned = await this.transitions.apply(tx, {
        manuscriptId,
        action: "MARK_READY_FOR_PUBLICATION",
        actor: user,
        reason:
          "The author-approved final proof was confirmed as ready for publication.",
        metadata: {
          productionRecordId: production.id,
          finalApprovedProofFileId: production.proofFileId,
          readyForPublicationAt: readyAt.toISOString(),
        },
      });

      return {
        productionRecordId: production.id,
        finalApprovedProofFileId: production.proofFileId,
        readyForPublicationAt: readyAt,
        status: "READY" as const,
        recordedEmails: transitioned.recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);

    return {
      productionRecordId: result.productionRecordId,
      finalApprovedProofFileId:
        result.finalApprovedProofFileId,
      readyForPublicationAt:
        result.readyForPublicationAt,
      status: result.status,
    };
  }
  async publicationOptions(
    manuscriptId: string,
    user: RequestUser,
  ) {
    const manuscript = await this.prisma.manuscript.findFirst({
      where: {
        id: manuscriptId,
        deletedAt: null,
        journalId:
          user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
          !user.journalIds.length
            ? undefined
            : { in: user.journalIds },
      },
      select: {
        id: true,
        journalId: true,
        journal: {
          select: {
            id: true,
            name: true,
            shortName: true,
            volumes: {
              orderBy: [
                { year: "desc" },
                { number: "desc" },
              ],
              select: {
                id: true,
                number: true,
                year: true,
                issues: {
                  orderBy: {
                    number: "desc",
                  },
                  select: {
                    id: true,
                    number: true,
                    title: true,
                    publishedAt: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!manuscript) {
      throw new NotFoundException(
        "Manuscript not found for publication.",
      );
    }

    return {
      journal: manuscript.journal,
    };
  }

  async updatePublicationMetadata(
    manuscriptId: string,
    dto: {
      volumeId?: string;
      issueId?: string;
      pageRange?: string;
      publicUrl?: string;
    },
    user: RequestUser,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const production = await tx.productionRecord.findFirst({
        where: {
          manuscriptId,
          status: {
            in: ["COPYEDITING", "PROOFREADING", "READY", "PUBLISHED"],
          },
          manuscript: {
            deletedAt: null,
            journalId:
              user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
              !user.journalIds.length
                ? undefined
                : { in: user.journalIds },
          },
        },
        include: {
          manuscript: {
            select: {
              id: true,
              title: true,
              journalId: true,
              publicationDate: true,
            },
          },
        },
      });

      if (!production) {
        throw new NotFoundException(
          "Publication record not found.",
        );
      }

      let resolvedVolumeId =
        dto.volumeId ?? production.volumeId;
      let resolvedIssueId =
        dto.issueId ?? production.issueId;

      if (dto.issueId) {
        const issue = await tx.issue.findFirst({
          where: {
            id: dto.issueId,
            volume: {
              journalId: production.manuscript.journalId,
            },
          },
          select: {
            id: true,
            volumeId: true,
          },
        });

        if (!issue) {
          throw new BadRequestException(
            "The selected issue does not belong to this manuscript's journal.",
          );
        }

        if (
          dto.volumeId &&
          dto.volumeId !== issue.volumeId
        ) {
          throw new BadRequestException(
            "The selected issue does not belong to the selected volume.",
          );
        }

        resolvedIssueId = issue.id;
        resolvedVolumeId = issue.volumeId;
      } else if (dto.volumeId) {
        const volume = await tx.volume.findFirst({
          where: {
            id: dto.volumeId,
            journalId: production.manuscript.journalId,
          },
          select: {
            id: true,
          },
        });

        if (!volume) {
          throw new BadRequestException(
            "The selected volume does not belong to this manuscript's journal.",
          );
        }

        if (
          production.issueId &&
          production.volumeId !== dto.volumeId
        ) {
          resolvedIssueId = null;
        }
      }

      if (
        production.doi &&
        (
          (dto.volumeId !== undefined &&
            dto.volumeId !== production.volumeId) ||
          (dto.issueId !== undefined &&
            dto.issueId !== production.issueId)
        )
      ) {
        throw new ConflictException(
          "Volume and Issue cannot be changed after a DOI has been allocated.",
        );
      }

      let doi = production.doi;

      if (!doi && resolvedIssueId) {
        const journal = await tx.journal.findUnique({
          where: {
            id: production.manuscript.journalId,
          },
          select: {
            doiCode: true,
            shortName: true,
            settings: {
              where: {
                key: {
                  in: [
                    "doi.enabled",
                    "doi.prefix",
                    "doi.suffixPattern",
                  ],
                },
              },
              select: {
                key: true,
                value: true,
              },
            },
          },
        });

        if (!journal) {
          throw new NotFoundException(
            "Journal DOI configuration was not found.",
          );
        }

        const doiSettings = new Map(
          journal.settings.map((setting) => [
            setting.key,
            setting.value,
          ]),
        );

        const doiEnabled =
          doiSettings.get("doi.enabled") === true;

        if (doiEnabled) {
          if (!resolvedVolumeId) {
            throw new BadRequestException(
              "A Volume and Issue are required before a DOI can be allocated.",
            );
          }

          const prefixValue =
            doiSettings.get("doi.prefix");
          const patternValue =
            doiSettings.get("doi.suffixPattern");

          const prefix =
            typeof prefixValue === "string"
              ? prefixValue.trim()
              : "";

          const suffixPattern =
            typeof patternValue === "string" &&
            patternValue.trim()
              ? patternValue.trim()
              : "{JOURNAL}.{VOLUME2}.{ISSUE2}.{ARTICLE3}";

          if (!/^10\.\d{4,9}$/.test(prefix)) {
            throw new BadRequestException(
              "A valid DOI prefix must be configured before DOI allocation.",
            );
          }

          const issue = await tx.issue.findFirst({
            where: {
              id: resolvedIssueId,
              volumeId: resolvedVolumeId,
              volume: {
                journalId:
                  production.manuscript.journalId,
              },
            },
            select: {
              id: true,
              number: true,
              volume: {
                select: {
                  number: true,
                },
              },
            },
          });

          if (!issue) {
            throw new BadRequestException(
              "The selected Volume and Issue are invalid for this journal.",
            );
          }

          if (
            !/^\d+$/.test(issue.volume.number) ||
            !/^\d+$/.test(issue.number)
          ) {
            throw new BadRequestException(
              "Numeric Volume and Issue numbers are required for automatic DOI allocation.",
            );
          }

          await tx.$executeRaw`
            SELECT pg_advisory_xact_lock(
              hashtext(${`doi-issue:${issue.id}`})
            )
          `;

          const articleSequence =
            (await tx.productionRecord.count({
              where: {
                issueId: issue.id,
                doi: {
                  not: null,
                },
              },
            })) + 1;

          if (articleSequence > 999) {
            throw new ConflictException(
              "No ARTICLE3 DOI identifiers remain available for this Issue.",
            );
          }

          const journalCode = (
            journal.doiCode?.trim() ||
            journal.shortName.trim()
          ).toLowerCase();

          const volumeNumber =
            issue.volume.number.padStart(2, "0");

          const issueNumber =
            issue.number.padStart(2, "0");

          const articleNumber =
            articleSequence
              .toString()
              .padStart(3, "0");

          const suffix = suffixPattern
            .replaceAll("{JOURNAL}", journalCode)
            .replaceAll("{VOLUME2}", volumeNumber)
            .replaceAll("{ISSUE2}", issueNumber)
            .replaceAll("{ARTICLE3}", articleNumber);

          if (/\{[A-Z0-9_]+\}/.test(suffix)) {
            throw new BadRequestException(
              "The DOI suffix pattern contains unsupported placeholders.",
            );
          }

          if (!suffix || /\s/.test(suffix)) {
            throw new BadRequestException(
              "The DOI suffix pattern produced an invalid DOI suffix.",
            );
          }

          doi = `${prefix}/${suffix}`;
        }
      }
const pageRange =
        dto.pageRange !== undefined
          ? dto.pageRange.trim() || null
          : production.pageRange;

      const publicUrl =
        dto.publicUrl !== undefined
          ? dto.publicUrl.trim() || null
          : production.publicUrl;

      const updated =
        await tx.productionRecord.update({
          where: {
            id: production.id,
          },
          data: {
            doi,
            volumeId: resolvedVolumeId,
            issueId: resolvedIssueId,
            pageRange,
            publicUrl,
          },
        });

      if (production.status === "PUBLISHED") {
        const publicationDate =
          production.manuscript.publicationDate ??
          production.publishedAt ??
          new Date();

        await tx.publishedArticle.upsert({
          where: {
            manuscriptId,
          },
          create: {
            manuscriptId,
            title: production.manuscript.title,
            issueId: resolvedIssueId,
            doi,
            pageRange,
            publicUrl,
            publicationDate,
          },
          update: {
            title: production.manuscript.title,
            issueId: resolvedIssueId,
            doi,
            pageRange,
            publicUrl,
            publicationDate,
          },
        });
      }

      return updated;
    });
  }
  async publishManuscript(
    manuscriptId: string,
    user: RequestUser,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const production = await tx.productionRecord.findFirst({
        where: {
          manuscriptId,
          status: "READY",
          readyForPublicationAt: {
            not: null,
          },
          finalApprovedProofFileId: {
            not: null,
          },
          manuscript: {
            deletedAt: null,
            status: "READY_FOR_PUBLICATION",
            journalId:
              user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
              !user.journalIds.length
                ? undefined
                : { in: user.journalIds },
          },
        },
        include: {
          finalApprovedProofFile: true,
          manuscript: {
            select: {
              id: true,
              title: true,
              publicationDate: true,
            },
          },
        },
      });

      if (!production) {
        throw new NotFoundException(
          "The manuscript is not ready for publication.",
        );
      }

      if (
        !production.finalApprovedProofFileId ||
        !production.finalApprovedProofFile ||
        !production.finalApprovedProofFile.active ||
        production.finalApprovedProofFile.deletedAt ||
        production.finalApprovedProofFile.processingStatus !== "UPLOADED" ||
        production.finalApprovedProofFile.category !== "PROOF"
      ) {
        throw new ConflictException(
          "A finalized and approved proof is required before publication.",
        );
      }

      if (production.publishedAt) {
        throw new ConflictException(
          "This manuscript has already been published.",
        );
      }

      const publishedAt = new Date();

      const updatedProduction =
        await tx.productionRecord.updateMany({
          where: {
            id: production.id,
            manuscriptId,
            status: "READY",
            publishedAt: null,
            finalApprovedProofFileId:
              production.finalApprovedProofFileId,
          },
          data: {
            status: "PUBLISHED",
            publishedAt,
          },
        });

      if (updatedProduction.count !== 1) {
        throw new ConflictException(
          "The manuscript could not be published because the production state changed.",
        );
      }

      const updatedManuscript =
        await tx.manuscript.updateMany({
          where: {
            id: manuscriptId,
            status: "READY_FOR_PUBLICATION",
            deletedAt: null,
          },
          data: {
            publicationDate: publishedAt,
          },
        });

      if (updatedManuscript.count !== 1) {
        throw new ConflictException(
          "The publication date could not be recorded because the manuscript state changed.",
        );
      }

      await tx.publishedArticle.upsert({
        where: {
          manuscriptId,
        },
        create: {
          manuscriptId,
          title: production.manuscript.title,
          issueId: production.issueId,
          doi: production.doi,
          pageRange: production.pageRange,
          publicUrl: production.publicUrl,
          publicationDate: publishedAt,
        },
        update: {
          title: production.manuscript.title,
          issueId: production.issueId,
          doi: production.doi,
          pageRange: production.pageRange,
          publicUrl: production.publicUrl,
          publicationDate: publishedAt,
        },
      });
      const transitioned = await this.transitions.apply(tx, {
        manuscriptId,
        action: "PUBLISH_MANUSCRIPT",
        actor: user,
        reason:
          "The final approved proof was published.",
        metadata: {
          productionRecordId: production.id,
          finalApprovedProofFileId:
            production.finalApprovedProofFileId,
          publishedAt: publishedAt.toISOString(),
          doi: production.doi,
          volumeId: production.volumeId,
          issueId: production.issueId,
          pageRange: production.pageRange,
          publicUrl: production.publicUrl,
        },
      });

      return {
        productionRecordId: production.id,
        finalApprovedProofFileId:
          production.finalApprovedProofFileId,
        publishedAt,
        status: "PUBLISHED" as const,
        recordedEmails: transitioned.recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);

    return {
      productionRecordId: result.productionRecordId,
      finalApprovedProofFileId:
        result.finalApprovedProofFileId,
      publishedAt: result.publishedAt,
      status: result.status,
    };
  }
  async generateWorkingDocument(
    manuscriptId: string,
    user: RequestUser,
  ) {
    const production =
      await this.prisma.productionRecord.findFirst({
        where: {
          manuscriptId,
          status: "COPYEDITING",
          manuscript: {
            deletedAt: null,
            journalId:
              user.roleKeys.includes(
                "SYSTEM_ADMINISTRATOR",
              ) ||
              !user.journalIds.length
                ? undefined
                : {
                    in: user.journalIds,
                  },
          },
        },
        include: {
          manuscript: {
            select: {
              id: true,
              manuscriptId: true,
              journal: {
                select: {
                  settings: {
                    where: {
                      key: "doi.enabled",
                    },
                    select: {
                      key: true,
                      value: true,
                    },
                  },
                },
              },
            },
          },
          acceptedSourceFile: true,
          workingFile: true,
        },
      });

    if (!production) {
      throw new NotFoundException(
        "Production record not found for this manuscript",
      );
    }

    const doiAllocationEnabled =
      production.manuscript.journal.settings.some(
        (setting) =>
          setting.key === "doi.enabled" &&
          setting.value === true,
      );

    if (doiAllocationEnabled && !production.doi) {
      throw new ConflictException(
        "Assign a Volume and Issue to allocate the DOI before preparing the manuscript for copyediting.",
      );
    }

    if (production.workingFileId) {
      if (!production.workingFile) {
        throw new ConflictException(
          "The Production Working DOCX reference is invalid",
        );
      }

      return {
        productionRecordId: production.id,
        generated: false,
        file: serializeProductionFile(
          production.workingFile,
        ),
      };
    }

    if (
      production.copyeditedFileId ||
      production.copyeditingCompletedAt
    ) {
      throw new ConflictException(
        "Production Working DOCX cannot be generated after copyediting has been completed",
      );
    }

    const acceptedSource =
      production.acceptedSourceFile;

    if (!acceptedSource) {
      throw new ConflictException(
        "Production does not have a frozen accepted source file",
      );
    }

    if (
      !acceptedSource.active ||
      acceptedSource.deletedAt ||
      !["UPLOADED", "APPROVED"].includes(acceptedSource.processingStatus)
    ) {
      throw new ConflictException(
        "The frozen accepted production source is no longer available",
      );
    }

    if (!acceptedSource.versionId) {
      throw new ConflictException(
        "The accepted production source is not linked to an accepted manuscript version",
      );
    }

    if (
      !production.productionPackageSnapshot ||
      typeof production.productionPackageSnapshot !==
        "object" ||
      Array.isArray(
        production.productionPackageSnapshot,
      )
    ) {
      throw new ConflictException(
        "Production package snapshot is missing or invalid",
      );
    }

    const rawSnapshot =
      production.productionPackageSnapshot as Record<
        string,
        unknown
      >;

    const timeline =
      rawSnapshot.timeline &&
      typeof rawSnapshot.timeline === "object" &&
      !Array.isArray(rawSnapshot.timeline)
        ? (rawSnapshot.timeline as Record<
            string,
            unknown
          >)
        : {};

    const normalizedSnapshot = {
      ...rawSnapshot,
      editorialHistory: {
        receivedAt:
          typeof timeline.originalSubmissionDate ===
          "string"
            ? timeline.originalSubmissionDate
            : null,
        revisionCount:
          typeof timeline.reviewRoundCount ===
          "number"
            ? timeline.reviewRoundCount
            : null,
        acceptedAt:
          typeof timeline.acceptanceDate ===
          "string"
            ? timeline.acceptanceDate
            : null,
        publishedAt: null,
      },
    } as unknown as ProductionPackageSnapshot;

    const workingBuffer =
      await this.productionDocuments.buildWorkingDocxBuffer(
        {
          storagePath:
            acceptedSource.storagePath,
          originalFilename:
            acceptedSource.originalFilename,
          mimeType:
            acceptedSource.mimeType,
        },
        normalizedSnapshot,
        production.doi,
      );

    const checksum =
      createHash("sha256")
        .update(workingBuffer)
        .digest("hex");

    const objectId =
      randomUUID();

    const manuscriptCode =
      production.manuscript.manuscriptId ??
      production.manuscript.id;

    const safeManuscriptCode =
      manuscriptCode
        .replace(
          /[^A-Za-z0-9._-]+/g,
          "-",
        )
        .replace(
          /^-+|-+$/g,
          "",
        ) || production.manuscript.id;

    const filename =
      `${safeManuscriptCode}-Production-Working.docx`;

    const generatedStorageFilename =
      `${objectId}-${filename}`;

    const storagePath =
      `manuscripts/${manuscriptId}/${acceptedSource.versionId}/production/working/${generatedStorageFilename}`;

    const mimeType =
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    await this.storage.putObjectBuffer(
      storagePath,
      workingBuffer,
      mimeType,
      {
        sha256: checksum,
        productionrecordid:
          production.id,
        sourcefileid:
          acceptedSource.id,
      },
    );

    try {
      const file =
        await this.prisma.$transaction(
          async (tx) => {
            const created =
              await tx.manuscriptFile.create({
                data: {
                  manuscriptId,
                  versionId:
                    acceptedSource.versionId,
                  originalFilename:
                    filename,
                  generatedStorageFilename,
                  mimeType,
                  sizeBytes:
                    BigInt(
                      workingBuffer.length,
                    ),
                  checksum,
                  uploadedById:
                    user.sub,
                  category:
                    "PRODUCTION_WORKING_MANUSCRIPT",
                  visibility:
                    "PRODUCTION_ONLY",
                  storagePath,
                  processingStatus:
                    "UPLOADED",
                  metadataSanitizationNote:
                    "Server-generated JEA Production Working DOCX.",
                  metadata: {
                    productionRecordId:
                      production.id,
                    productionStage:
                      "COPYEDITING",
                    acceptedSourceFileId:
                      acceptedSource.id,
                    generatedBy:
                      user.sub,
                  },
                },
              });

            const linked =
              await tx.productionRecord.updateMany({
                where: {
                  id: production.id,
                  manuscriptId,
                  status:
                    "COPYEDITING",
                  workingFileId:
                    null,
                  acceptedSourceFileId:
                    acceptedSource.id,
                },
                data: {
                  workingFileId:
                    created.id,
                },
              });

            if (linked.count !== 1) {
              throw new ConflictException(
                "The Production Working DOCX could not be linked because production changed during generation",
              );
            }

            return created;
          },
        );

      return {
        productionRecordId:
          production.id,
        generated: true,
        file:
          serializeProductionFile(
            file,
          ),
      };
    } catch (error) {
      try {
        await this.storage.deleteObject(
          storagePath,
        );
      } catch {
        // Preserve the original database error.
      }

      throw error;
    }
  }
}

function serializeProductionFile<
  T extends {
    sizeBytes: bigint;
  },
>(
  file: T,
) {
  return {
    ...file,
    sizeBytes:
      Number(file.sizeBytes),
  };
}
