import { CommunicationsService } from "../communications/communications.service";
import { buildReviewerRoleAssignedEmail } from "../communications/reviewer-role-assigned-email";
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { HeadObjectCommandOutput } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  ReviewerApplicationStatus,
  ReviewerExpertiseLevel,
} from "@prisma/client";
import { ROLE_KEYS } from "@jms/shared";
import { PrismaService } from "../../prisma/prisma.service";
import { StorageService } from "../../storage/storage.service";
import type { RequestUser } from "../../common/current-user.decorator";
import {
  CreateReviewerApplicationDto,
  FinalizeReviewerCvUploadDto,
  InitiateReviewerCvUploadDto,
  ReviewerApplicationDecisionDto,
  ReviewerApplicationListDto,
  ReviewerApplicationRequiredDecisionDto,
  ReviewerApplicationVerificationDto,
  UpdateReviewerApplicationDto,
  UpdateReviewerApplicationJelCodesDto,
  UpdateReviewerApplicationPublicationsDto,
} from "./reviewer-applications.dto";

const EDITABLE_STATUSES: ReviewerApplicationStatus[] = [
  "DRAFT",
  "MORE_INFORMATION_REQUIRED",
];

const SUBMITTABLE_STATUSES: ReviewerApplicationStatus[] = [
  "DRAFT",
  "MORE_INFORMATION_REQUIRED",
];

@Injectable()
export class ReviewerApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly communications: CommunicationsService,
  ) {}

  async getMine(user: RequestUser) {
    return this.prisma.reviewerApplication.findMany({
      where: {
        userId: user.sub,
        deletedAt: null,
      },
      include: this.applicationInclude(),
      orderBy: {
        createdAt: "desc",
      },
    });
  }

  async create(dto: CreateReviewerApplicationDto, user: RequestUser) {
    const journal = await this.prisma.journal.findFirst({
      where: { id: dto.journalId, active: true, deletedAt: null },
      select: { id: true },
    });
    if (!journal) throw new NotFoundException("Active journal not found");
    const account = await this.prisma.user.findFirst({
      where: {
        id: user.sub,
        active: true,
        deletedAt: null,
      },
      select: {
        email: true,
        firstName: true,
        lastName: true,
      },
    });

    if (!account) {
      throw new NotFoundException("User account not found");
    }

    const existing = await this.prisma.reviewerApplication.findFirst({
      where: {
        userId: user.sub,
        journalId: dto.journalId,
        deletedAt: null,
        status: {
          in: [
            "APPROVED",
            "DRAFT",
            "SUBMITTED",
            "UNDER_REVIEW",
            "MORE_INFORMATION_REQUIRED",
          ],
        },
      },
      select: {
        id: true,
        status: true,
      },
    });

    if (existing) {
      throw new ConflictException(
        "An active reviewer application already exists",
      );
    }

    const email = account.email.trim().toLowerCase();
    const name = applicantName(account);
    if (!name.firstName || !name.lastName || !email) {
      throw new BadRequestException(
        "Complete your account profile with a first name, last name, and email before starting a reviewer application.",
      );
    }

    return this.prisma.reviewerApplication.create({
      data: {
        userId: user.sub,
        journalId: dto.journalId,
        ...name,
        email,
      },
      include: this.applicationInclude(),
    });
  }

  async getOwn(applicationId: string, user: RequestUser) {
    const application = await this.prisma.reviewerApplication.findFirst({
      where: {
        id: applicationId,
        userId: user.sub,
        deletedAt: null,
      },
      include: this.applicationInclude(),
    });

    if (!application) {
      throw new NotFoundException("Reviewer application not found");
    }

    return application;
  }

  async update(
    applicationId: string,
    dto: UpdateReviewerApplicationDto,
    user: RequestUser,
  ) {
    const application = await this.assertOwnerCanEdit(applicationId, user);

    return this.prisma.reviewerApplication.update({
      where: {
        id: application.id,
      },
      data: {
        ...(dto.country !== undefined
          ? { country: cleanOptional(dto.country) }
          : {}),
        ...(dto.institution !== undefined
          ? { institution: cleanOptional(dto.institution) }
          : {}),
        ...(dto.department !== undefined
          ? { department: cleanOptional(dto.department) }
          : {}),
        ...(dto.academicTitle !== undefined
          ? { academicTitle: cleanOptional(dto.academicTitle) }
          : {}),
        ...(dto.highestAcademicDegree !== undefined
          ? {
              highestAcademicDegree: cleanOptional(dto.highestAcademicDegree),
            }
          : {}),
        ...(dto.institutionalProfileUrl !== undefined
          ? {
              institutionalProfileUrl: cleanOptional(
                dto.institutionalProfileUrl,
              ),
            }
          : {}),
        ...(dto.orcid !== undefined ? { orcid: cleanOptional(dto.orcid) } : {}),
        ...(dto.scopusAuthorId !== undefined
          ? {
              scopusAuthorId: cleanOptional(dto.scopusAuthorId),
            }
          : {}),
        ...(dto.wosResearcherId !== undefined
          ? {
              wosResearcherId: cleanOptional(dto.wosResearcherId),
            }
          : {}),
        ...(dto.googleScholarUrl !== undefined
          ? {
              googleScholarUrl: cleanOptional(dto.googleScholarUrl),
            }
          : {}),

        ...(dto.researchInterests !== undefined
          ? {
              researchInterests: cleanArray(dto.researchInterests),
            }
          : {}),
        ...(dto.keywords !== undefined
          ? { keywords: cleanArray(dto.keywords) }
          : {}),
        ...(dto.journalsReviewed !== undefined
          ? {
              journalsReviewed: cleanArray(dto.journalsReviewed),
            }
          : {}),

        ...(dto.yearsResearchExperience !== undefined
          ? {
              yearsResearchExperience: dto.yearsResearchExperience,
            }
          : {}),
        ...(dto.peerReviewedPublications !== undefined
          ? {
              peerReviewedPublications: dto.peerReviewedPublications,
            }
          : {}),
        ...(dto.previousReviewExperience !== undefined
          ? {
              previousReviewExperience: dto.previousReviewExperience,
            }
          : {}),
        ...(dto.biography !== undefined
          ? {
              biography: cleanOptional(dto.biography),
            }
          : {}),

        ...(dto.conflictOfInterestAccepted !== undefined
          ? {
              conflictOfInterestAccepted: dto.conflictOfInterestAccepted,
            }
          : {}),
        ...(dto.confidentialityAccepted !== undefined
          ? {
              confidentialityAccepted: dto.confidentialityAccepted,
            }
          : {}),
        ...(dto.responsibleAiAccepted !== undefined
          ? {
              responsibleAiAccepted: dto.responsibleAiAccepted,
            }
          : {}),
        ...(dto.informationAccuracyConfirmed !== undefined
          ? {
              informationAccuracyConfirmed: dto.informationAccuracyConfirmed,
            }
          : {}),
      },
      include: this.applicationInclude(),
    });
  }

  async setRepresentativePublications(
    applicationId: string,
    dto: UpdateReviewerApplicationPublicationsDto,
    user: RequestUser,
  ) {
    const application = await this.assertOwnerCanEdit(applicationId, user);

    const normalized = dto.representativePublications.map((publication) => ({
      title: publication.title.trim(),
      journal: publication.journal.trim(),
      year: publication.year,
      doi:
        publication.doi !== undefined ? cleanOptional(publication.doi) : null,
      url:
        publication.url !== undefined ? cleanOptional(publication.url) : null,
    }));

    const duplicateDois = normalized
      .map((publication) => publication.doi?.toLowerCase() ?? null)
      .filter((doi): doi is string => Boolean(doi))
      .filter((doi, index, all) => all.indexOf(doi) !== index);

    if (duplicateDois.length) {
      throw new BadRequestException(
        "Each representative publication DOI can only be entered once",
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.reviewerApplicationPublication.deleteMany({
        where: {
          applicationId: application.id,
        },
      });

      if (normalized.length) {
        await tx.reviewerApplicationPublication.createMany({
          data: normalized.map((publication) => ({
            applicationId: application.id,
            ...publication,
          })),
        });
      }
    });

    return this.getOwn(application.id, user);
  }
  async setJelCodes(
    applicationId: string,
    dto: UpdateReviewerApplicationJelCodesDto,
    user: RequestUser,
  ) {
    const application = await this.assertOwnerCanEdit(applicationId, user);

    const duplicateIds = dto.jelCodes
      .map((entry) => entry.jelCodeId)
      .filter((id, index, all) => all.indexOf(id) !== index);

    if (duplicateIds.length) {
      throw new BadRequestException("Each JEL code can only be selected once");
    }

    if (dto.jelCodes.length) {
      const validCount = await this.prisma.jelCode.count({
        where: {
          id: {
            in: dto.jelCodes.map((entry) => entry.jelCodeId),
          },
        },
      });

      if (validCount !== dto.jelCodes.length) {
        throw new BadRequestException(
          "One or more selected JEL codes are invalid or inactive",
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.reviewerApplicationJelCode.deleteMany({
        where: {
          applicationId: application.id,
        },
      });

      if (dto.jelCodes.length) {
        await tx.reviewerApplicationJelCode.createMany({
          data: dto.jelCodes.map((entry) => ({
            applicationId: application.id,
            jelCodeId: entry.jelCodeId,
            expertiseLevel: entry.expertiseLevel as ReviewerExpertiseLevel,
          })),
        });
      }
    });

    return this.getOwn(application.id, user);
  }

  async initiateCvUpload(
    applicationId: string,
    dto: InitiateReviewerCvUploadDto,
    user: RequestUser,
  ) {
    const application = await this.assertOwnerCanEdit(applicationId, user);

    const allowedMimeTypes = new Set([
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ]);

    if (!allowedMimeTypes.has(dto.mimeType)) {
      throw new BadRequestException("CV must be a PDF, DOC, or DOCX file");
    }

    const safeName = sanitizeFilename(dto.filename);
    const objectId = randomUUID();
    const generatedStorageFilename = `${objectId}-${safeName}`;
    const storagePath = `reviewer-applications/${application.id}/cv/${generatedStorageFilename}`;

    const document = await this.prisma.reviewerApplicationDocument.create({
      data: {
        applicationId: application.id,
        documentType: "CV",
        originalFilename: safeName,
        generatedStorageFilename,
        mimeType: dto.mimeType,
        sizeBytes: BigInt(dto.sizeBytes),
        checksum: dto.checksum.toLowerCase(),
        storagePath,
        active: false,
      },
    });

    const uploadUrl = await getSignedUrl(
      this.s3Client(),
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: storagePath,
        ContentType: dto.mimeType,
        Metadata: {
          sha256: dto.checksum.toLowerCase(),
        },
        ChecksumSHA256: checksumHeader(dto.checksum),
      }),
      uploadSigningOptions(),
    );

    return {
      document: serializeApplicationDocument(document),
      uploadUrl,
      headers: {
        "Content-Type": dto.mimeType,
        "x-amz-meta-sha256": dto.checksum.toLowerCase(),
        "x-amz-checksum-sha256": checksumHeader(dto.checksum),
      },
    };
  }

  async finalizeCvUpload(
    applicationId: string,
    documentId: string,
    dto: FinalizeReviewerCvUploadDto,
    user: RequestUser,
  ) {
    const application = await this.assertOwnerCanEdit(applicationId, user);

    const document = await this.prisma.reviewerApplicationDocument.findFirst({
      where: {
        id: documentId,
        applicationId: application.id,
        documentType: "CV",
        active: false,
        deletedAt: null,
      },
    });

    if (!document) {
      throw new NotFoundException("Pending CV upload not found");
    }

    let object: HeadObjectCommandOutput;

    try {
      object = await this.storage.headObject(document.storagePath);
    } catch {
      throw new BadRequestException("Uploaded CV could not be verified");
    }

    if (
      object.ContentLength !== undefined &&
      BigInt(object.ContentLength) !== document.sizeBytes
    ) {
      throw new BadRequestException("Uploaded CV size does not match");
    }

    if (object.ContentType && object.ContentType !== document.mimeType) {
      throw new BadRequestException("Uploaded CV type does not match");
    }

    if (
      dto.checksum.toLowerCase() !== document.checksum.toLowerCase() ||
      object.Metadata?.sha256?.toLowerCase() !== document.checksum.toLowerCase()
    ) {
      throw new BadRequestException(
        "Uploaded CV checksum could not be verified",
      );
    }

    const finalized = await this.prisma.$transaction(async (tx) => {
      await tx.reviewerApplicationDocument.updateMany({
        where: {
          applicationId: application.id,
          documentType: "CV",
          active: true,
          deletedAt: null,
        },
        data: {
          active: false,
          deletedAt: new Date(),
        },
      });

      return tx.reviewerApplicationDocument.update({
        where: {
          id: document.id,
        },
        data: {
          active: true,
          deletedAt: null,
        },
      });
    });

    return serializeApplicationDocument(finalized);
  }

  async getOwnCvSignedUrl(applicationId: string, user: RequestUser) {
    await this.getOwn(applicationId, user);
    return this.cvSignedUrl(applicationId);
  }

  async getEditorialCvSignedUrl(applicationId: string, editor: RequestUser) {
    await this.getEditorial(applicationId, editor);
    return this.cvSignedUrl(applicationId);
  }

  async submit(applicationId: string, user: RequestUser) {
    const application = await this.prisma.reviewerApplication.findFirst({
      where: {
        id: applicationId,
        userId: user.sub,
        deletedAt: null,
      },
      include: {
        jelCodes: true,
        representativePublications: {
          orderBy: [{ year: "desc" as const }, { createdAt: "asc" as const }],
        },
        documents: {
          where: {
            documentType: "CV",
            active: true,
            deletedAt: null,
          },
        },
      },
    });

    if (!application) {
      throw new NotFoundException("Reviewer application not found");
    }

    if (!SUBMITTABLE_STATUSES.includes(application.status)) {
      throw new ConflictException(
        "Reviewer application cannot be submitted in its current status",
      );
    }

    if (!application.journalId) {
      throw new ConflictException(
        "Select a verified journal for this legacy application before submitting.",
      );
    }
    const journal = await this.prisma.journal.findFirst({
      where: { id: application.journalId, active: true, deletedAt: null },
    });
    if (!journal)
      throw new ConflictException("The application journal is unavailable.");

    const missing = this.validateSubmission(application);

    if (missing.length) {
      throw new BadRequestException({
        message: "Reviewer application is incomplete",
        missingFields: missing,
      });
    }

    await this.assertApplicantNameMatches(user.sub, application);

    return this.prisma.reviewerApplication.update({
      where: {
        id: application.id,
      },
      data: {
        status: "SUBMITTED",
        submittedAt: new Date(),
        reviewedById: null,
        reviewedAt: null,
        decisionNote: null,
      },
      include: this.applicationInclude(),
    });
  }

  async withdraw(applicationId: string, user: RequestUser) {
    const application = await this.prisma.reviewerApplication.findFirst({
      where: {
        id: applicationId,
        userId: user.sub,
        deletedAt: null,
      },
    });

    if (!application) {
      throw new NotFoundException("Reviewer application not found");
    }

    if (["APPROVED", "REJECTED", "WITHDRAWN"].includes(application.status)) {
      throw new ConflictException(
        "Reviewer application cannot be withdrawn in its current status",
      );
    }

    return this.prisma.reviewerApplication.update({
      where: {
        id: application.id,
      },
      data: {
        status: "WITHDRAWN",
      },
      include: this.applicationInclude(),
    });
  }

  async reopen(applicationId: string, user: RequestUser) {
    const application = await this.prisma.reviewerApplication.findFirst({
      where: {
        id: applicationId,
        userId: user.sub,
        deletedAt: null,
      },
    });

    if (!application) {
      throw new NotFoundException("Reviewer application not found");
    }

    if (application.status !== "WITHDRAWN") {
      throw new ConflictException(
        "Only a withdrawn reviewer application can be reopened",
      );
    }

    return this.prisma.reviewerApplication.update({
      where: {
        id: application.id,
      },
      data: {
        status: "DRAFT",
      },
      include: this.applicationInclude(),
    });
  }
  async listEditorial(query: ReviewerApplicationListDto, editor: RequestUser) {
    const scope = this.editorialScope(editor);
    return this.prisma.reviewerApplication.findMany({
      where: {
        deletedAt: null,
        ...scope,
        ...(query.status
          ? {
              status: query.status as ReviewerApplicationStatus,
            }
          : {}),
        ...(query.q
          ? {
              OR: [
                {
                  fullName: {
                    contains: query.q,
                    mode: "insensitive",
                  },
                },
                {
                  email: {
                    contains: query.q,
                    mode: "insensitive",
                  },
                },
                {
                  institution: {
                    contains: query.q,
                    mode: "insensitive",
                  },
                },
                {
                  country: {
                    contains: query.q,
                    mode: "insensitive",
                  },
                },
              ],
            }
          : {}),
      },
      include: this.applicationInclude(),
      orderBy: [
        {
          submittedAt: "desc",
        },
        {
          createdAt: "desc",
        },
      ],
    });
  }

  async getEditorial(applicationId: string, editor: RequestUser) {
    const scope = this.editorialScope(editor);
    const application = await this.prisma.reviewerApplication.findFirst({
      where: {
        id: applicationId,
        deletedAt: null,
        ...scope,
      },
      include: this.applicationInclude(),
    });

    if (!application) {
      throw new NotFoundException("Reviewer application not found");
    }

    return application;
  }

  async markUnderReview(applicationId: string, editor: RequestUser) {
    const application = await this.getEditorial(applicationId, editor);

    if (application.status !== "SUBMITTED") {
      throw new ConflictException(
        "Only submitted applications can be moved under review",
      );
    }

    return this.prisma.reviewerApplication.update({
      where: {
        id: application.id,
      },
      data: {
        status: "UNDER_REVIEW",
        reviewedById: editor.sub,
        reviewedAt: new Date(),
      },
      include: this.applicationInclude(),
    });
  }

  async requestInformation(
    applicationId: string,
    dto: ReviewerApplicationRequiredDecisionDto,
    editor: RequestUser,
  ) {
    const application = await this.getEditorial(applicationId, editor);

    if (!["SUBMITTED", "UNDER_REVIEW"].includes(application.status)) {
      throw new ConflictException(
        "Additional information cannot be requested in the current status",
      );
    }

    return this.prisma.reviewerApplication.update({
      where: {
        id: application.id,
      },
      data: {
        status: "MORE_INFORMATION_REQUIRED",
        reviewedById: editor.sub,
        reviewedAt: new Date(),
        decisionNote: dto.note.trim(),
      },
      include: this.applicationInclude(),
    });
  }

  async reject(
    applicationId: string,
    dto: ReviewerApplicationRequiredDecisionDto,
    editor: RequestUser,
  ) {
    const application = await this.getEditorial(applicationId, editor);

    if (!["SUBMITTED", "UNDER_REVIEW"].includes(application.status)) {
      throw new ConflictException(
        "Reviewer application cannot be rejected in its current status",
      );
    }

    return this.prisma.reviewerApplication.update({
      where: {
        id: application.id,
      },
      data: {
        status: "REJECTED",
        reviewedById: editor.sub,
        reviewedAt: new Date(),
        decisionNote: dto.note.trim(),
      },
      include: this.applicationInclude(),
    });
  }

  async updateVerification(
    applicationId: string,
    dto: ReviewerApplicationVerificationDto,
    editor: RequestUser,
  ) {
    const application = await this.prisma.reviewerApplication.findFirst({
      where: {
        id: applicationId,
        deletedAt: null,
        ...this.editorialScope(editor),
      },
    });

    if (!application) {
      throw new NotFoundException("Reviewer application not found");
    }

    if (!["SUBMITTED", "UNDER_REVIEW"].includes(application.status)) {
      throw new ConflictException(
        "Reviewer application verification cannot be updated in its current status",
      );
    }

    return this.prisma.reviewerApplication.update({
      where: {
        id: application.id,
      },
      data: {
        identityVerified: dto.identityVerified,
        affiliationVerified: dto.affiliationVerified,
        scholarlyProfileVerified: dto.scholarlyProfileVerified,
        publicationsVerified: dto.publicationsVerified,
        expertiseVerified: dto.expertiseVerified,
        verificationNote:
          dto.verificationNote !== undefined
            ? cleanOptional(dto.verificationNote)
            : application.verificationNote,
        reviewedById: editor.sub,
      },
      include: this.applicationInclude(),
    });
  }
  async approve(
    applicationId: string,
    dto: ReviewerApplicationDecisionDto,
    editor: RequestUser,
  ) {
    const application = await this.prisma.reviewerApplication.findFirst({
      where: {
        id: applicationId,
        deletedAt: null,
        ...this.editorialScope(editor),
      },
      include: {
        jelCodes: true,
        representativePublications: {
          orderBy: [{ year: "desc" as const }, { createdAt: "asc" as const }],
        },
        documents: {
          where: {
            documentType: "CV",
            active: true,
            deletedAt: null,
          },
        },
      },
    });

    if (!application) {
      throw new NotFoundException("Reviewer application not found");
    }

    if (!["SUBMITTED", "UNDER_REVIEW"].includes(application.status)) {
      throw new ConflictException(
        "Reviewer application cannot be approved in its current status",
      );
    }

    const missing = this.validateSubmission(application);

    if (missing.length) {
      throw new BadRequestException({
        message: "Reviewer application is incomplete",
        missingFields: missing,
      });
    }

    if (!application.userId) {
      throw new BadRequestException(
        "Reviewer application is not linked to a user account",
      );
    }

    if (!application.journalId) {
      throw new ConflictException(
        "This legacy application must be linked to a verified journal before approval.",
      );
    }
    await this.assertApplicantNameMatches(application.userId, application);

    const journalId = application.journalId;
    const journal = await this.prisma.journal.findFirst({
      where: { id: journalId, active: true, deletedAt: null },
      select: { name: true, shortName: true },
    });
    if (!journal) throw new NotFoundException("Active journal not found");
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.reviewerApplication.updateMany({
        where: {
          id: application.id,
          journalId,
          deletedAt: null,
          status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
          updatedAt: application.updatedAt,
        },
        data: { status: "UNDER_REVIEW" },
      });
      if (claimed.count !== 1)
        throw new ConflictException(
          "Application changed. Reload before approving.",
        );
      const reviewerByUser = await tx.reviewer.findUnique({
        where: {
          userId: application.userId!,
        },
      });

      const reviewerByEmail = await tx.reviewer.findUnique({
        where: {
          email: application.email,
        },
      });

      if (
        reviewerByUser &&
        reviewerByEmail &&
        reviewerByUser.id !== reviewerByEmail.id
      ) {
        throw new ConflictException(
          "Reviewer account conflicts with an existing reviewer record",
        );
      }

      const existingReviewer = reviewerByUser ?? reviewerByEmail;

      const reviewerData = {
        userId: application.userId,
        applicationId: application.id,

        name: application.fullName,
        email: application.email,

        institution: application.institution,
        department: application.department,
        academicTitle: application.academicTitle,
        highestAcademicDegree: application.highestAcademicDegree,
        institutionalProfileUrl: application.institutionalProfileUrl,
        country: application.country,

        orcid: application.orcid,
        scopusAuthorId: application.scopusAuthorId,
        wosResearcherId: application.wosResearcherId,
        googleScholarUrl: application.googleScholarUrl,

        expertise: application.researchInterests,
        researchInterests: application.researchInterests,
        keywords: application.keywords,

        yearsResearchExperience: application.yearsResearchExperience,
        peerReviewedPublications: application.peerReviewedPublications,
        previousReviewExperience: application.previousReviewExperience,
        journalsReviewed: application.journalsReviewed,
        biography: application.biography,

        active: true,
        blacklisted: false,
        deletedAt: null,
      };

      const reviewer = existingReviewer
        ? await tx.reviewer.update({
            where: {
              id: existingReviewer.id,
            },
            data: reviewerData,
          })
        : await tx.reviewer.create({
            data: reviewerData,
          });

      await tx.reviewerJelCode.updateMany({
        where: {
          reviewerId: reviewer.id,
        },
        data: {
          active: false,
        },
      });

      for (const jel of application.jelCodes) {
        await tx.reviewerJelCode.upsert({
          where: {
            reviewerId_jelCodeId: {
              reviewerId: reviewer.id,
              jelCodeId: jel.jelCodeId,
            },
          },
          create: {
            reviewerId: reviewer.id,
            jelCodeId: jel.jelCodeId,
            expertiseLevel: jel.expertiseLevel,
            verified: true,
            verifiedById: editor.sub,
            verifiedAt: now,
            active: true,
          },
          update: {
            expertiseLevel: jel.expertiseLevel,
            verified: true,
            verifiedById: editor.sub,
            verifiedAt: now,
            active: true,
          },
        });
      }

      const reviewerRole = await tx.role.findUnique({
        where: {
          key: ROLE_KEYS.reviewer,
        },
      });

      if (!reviewerRole || !reviewerRole.active) {
        throw new ConflictException(
          "Reviewer role is not configured or is inactive",
        );
      }

      const existingUserRole = await tx.userRole.findFirst({
        where: {
          userId: application.userId!,
          roleId: reviewerRole.id,
          journalId,
        },
      });

      if (existingUserRole) {
        if (!existingUserRole.active) {
          await tx.userRole.update({
            where: {
              id: existingUserRole.id,
            },
            data: {
              active: true,
            },
          });
        }
      } else {
        await tx.userRole.create({
          data: {
            userId: application.userId!,
            roleId: reviewerRole.id,
            journalId,
            active: true,
            primary: false,
          },
        });
      }

      await tx.user.update({
        where: {
          id: application.userId!,
        },
        data: {
          orcid: application.orcid,
          institution: application.institution,
          department: application.department,
          academicTitle: application.academicTitle,
          country: application.country,
          biography: application.biography,
          expertise: application.researchInterests,
          keywords: application.keywords,
          jelClassifications: [],
          scopusAuthorId: application.scopusAuthorId,
          wosResearcherId: application.wosResearcherId,
          googleScholarUrl: application.googleScholarUrl,
        },
      });

      const approved = await tx.reviewerApplication.update({
        where: {
          id: application.id,
        },
        data: {
          status: "APPROVED",
          reviewedById: editor.sub,
          reviewedAt: now,
          decisionNote: dto.note?.trim() || null,
        },
        include: this.applicationInclude(),
      });

      return {
        approved,
        notifyRoleAssigned: !existingUserRole?.active,
      };
    });

    if (result.notifyRoleAssigned) {
      try {
        const recipient = await this.prisma.user.findUnique({
          where: { id: application.userId! },
          select: { email: true, fullName: true },
        });
        if (!recipient) {
          console.warn("Reviewer role notification recipient unavailable.");
        } else {
          await this.communications.sendJournalEmail({
            ...buildReviewerRoleAssignedEmail(journal),
            toEmail: recipient.email,
            recipientType: "User",
            recipientName: recipient.fullName ?? undefined,
            idempotencyKey: `reviewer-role-approved:${application.id}`,
          });
        }
      } catch {
        console.warn("Reviewer approval saved, but role notification failed.");
      }
    }

    return result.approved;
  }

  private editorialScope(editor: RequestUser): { journalId?: string } {
    if (editor.activeRoleKey === ROLE_KEYS.systemAdministrator) return {};
    if (
      editor.activeRoleKey !== ROLE_KEYS.managingEditor ||
      !editor.activeJournalId ||
      !editor.journalIds.includes(editor.activeJournalId)
    ) {
      throw new ForbiddenException(
        "An active Managing Editor journal workspace is required.",
      );
    }
    return { journalId: editor.activeJournalId };
  }

  async bindLegacyJournal(
    applicationId: string,
    journalId: string,
    editor: RequestUser,
  ) {
    if (editor.activeRoleKey !== ROLE_KEYS.systemAdministrator) {
      throw new ForbiddenException(
        "Only the System Administrator can link legacy applications.",
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const application = await tx.reviewerApplication.findFirst({
        where: { id: applicationId, journalId: null, deletedAt: null },
      });
      if (!application)
        throw new ConflictException(
          "Only an unlinked legacy application can be linked.",
        );
      const journal = await tx.journal.findFirst({
        where: { id: journalId, active: true, deletedAt: null },
      });
      if (!journal) throw new NotFoundException("Active journal not found");
      if (application.userId) {
        const duplicate = await tx.reviewerApplication.findFirst({
          where: {
            id: { not: applicationId },
            userId: application.userId,
            journalId,
            deletedAt: null,
            status: {
              in: [
                "DRAFT",
                "SUBMITTED",
                "UNDER_REVIEW",
                "MORE_INFORMATION_REQUIRED",
                "APPROVED",
              ],
            },
          },
          select: { id: true },
        });
        if (duplicate)
          throw new ConflictException(
            "An active application already exists for this user and journal. Review the records before linking.",
          );
      }
      const claimed = await tx.reviewerApplication.updateMany({
        where: {
          id: applicationId,
          journalId: null,
          updatedAt: application.updatedAt,
        },
        data: {
          journalId,
          ...(application.status === "APPROVED"
            ? {
                status: "UNDER_REVIEW",
                reviewedById: null,
                reviewedAt: null,
                decisionNote: null,
              }
            : {}),
        },
      });
      if (claimed.count !== 1)
        throw new ConflictException("Application changed. Reload and retry.");
      await tx.auditLog.create({
        data: {
          userId: editor.sub,
          action: "reviewer_application.legacy_journal_linked",
          entityType: "ReviewerApplication",
          entityId: applicationId,
          journalId,
          previousValues: { journalId: null, status: application.status },
          newValues: {
            journalId,
            requiresNewApproval: application.status === "APPROVED",
          },
        },
      });
      return tx.reviewerApplication.findUnique({
        where: { id: applicationId },
        include: this.applicationInclude(),
      });
    });
  }

  private async cvSignedUrl(applicationId: string) {
    const document = await this.prisma.reviewerApplicationDocument.findFirst({
      where: {
        applicationId,
        documentType: "CV",
        active: true,
        deletedAt: null,
      },
      orderBy: {
        uploadedAt: "desc",
      },
    });

    if (!document) {
      throw new NotFoundException("CV not found");
    }

    const url = await getSignedUrl(
      this.s3Client(),
      new GetObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: document.storagePath,
        ResponseContentDisposition: `attachment; filename="${sanitizeFilename(document.originalFilename)}"`,
      }),
      { expiresIn: 300 },
    );

    return {
      url,
      expiresIn: 300,
      document: serializeApplicationDocument(document),
    };
  }

  private s3Client() {
    return new S3Client({
      region: process.env.S3_REGION,
      endpoint: process.env.S3_PUBLIC_ENDPOINT || process.env.S3_ENDPOINT,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY ?? "",
        secretAccessKey: process.env.S3_SECRET_KEY ?? "",
      },
    });
  }

  private async assertOwnerCanEdit(applicationId: string, user: RequestUser) {
    const application = await this.prisma.reviewerApplication.findFirst({
      where: {
        id: applicationId,
        userId: user.sub,
        deletedAt: null,
      },
    });

    if (!application) {
      throw new NotFoundException("Reviewer application not found");
    }

    if (!EDITABLE_STATUSES.includes(application.status)) {
      throw new ForbiddenException(
        "Reviewer application cannot be edited in its current status",
      );
    }

    return application;
  }

  private async assertApplicantNameMatches(
    userId: string,
    application: { firstName: string; lastName: string; fullName: string },
  ) {
    const account = await this.prisma.user.findFirst({
      where: { id: userId, active: true, deletedAt: null },
      select: { firstName: true, lastName: true },
    });
    const name = account && applicantName(account);
    if (
      !name?.firstName ||
      !name.lastName ||
      name.firstName !== application.firstName.trim() ||
      name.lastName !== application.lastName.trim() ||
      name.fullName !== application.fullName.trim()
    ) {
      throw new ConflictException(
        "The name on this application does not match the registered account. Contact the editorial office to resolve it before proceeding.",
      );
    }
  }

  private validateSubmission(application: {
    firstName: string;
    lastName: string;
    email: string;
    country: string | null;
    institution: string | null;
    academicTitle: string | null;
    highestAcademicDegree: string | null;
    researchInterests: string[];
    keywords: string[];
    biography: string | null;
    yearsResearchExperience: number | null;
    peerReviewedPublications: number | null;
    conflictOfInterestAccepted: boolean;
    confidentialityAccepted: boolean;
    responsibleAiAccepted: boolean;
    informationAccuracyConfirmed: boolean;
    jelCodes: unknown[];
    documents: unknown[];
  }) {
    const missing: string[] = [];

    if (!application.firstName.trim()) {
      missing.push("firstName");
    }

    if (!application.lastName.trim()) {
      missing.push("lastName");
    }

    if (!application.email.trim()) {
      missing.push("email");
    }

    if (!application.country?.trim()) {
      missing.push("country");
    }

    if (!application.institution?.trim()) {
      missing.push("institution");
    }

    if (!application.academicTitle?.trim()) {
      missing.push("academicTitle");
    }

    if (!application.highestAcademicDegree?.trim()) {
      missing.push("highestAcademicDegree");
    }

    if (!application.researchInterests.length) {
      missing.push("researchInterests");
    }

    if (!application.keywords.length) {
      missing.push("keywords");
    }

    if (!application.biography?.trim()) {
      missing.push("biography");
    }

    if (application.yearsResearchExperience === null) {
      missing.push("yearsResearchExperience");
    }

    if (application.peerReviewedPublications === null) {
      missing.push("peerReviewedPublications");
    }

    if (!application.jelCodes.length) {
      missing.push("jelCodes");
    }

    if (!application.documents.length) {
      missing.push("cv");
    }

    if (!application.conflictOfInterestAccepted) {
      missing.push("conflictOfInterestDeclaration");
    }

    if (!application.confidentialityAccepted) {
      missing.push("confidentialityDeclaration");
    }

    if (!application.responsibleAiAccepted) {
      missing.push("responsibleAiDeclaration");
    }

    if (!application.informationAccuracyConfirmed) {
      missing.push("informationAccuracyConfirmation");
    }

    return missing;
  }

  private applicationInclude() {
    return {
      journal: { select: { id: true, name: true, shortName: true } },
      jelCodes: {
        include: {
          jelCode: true,
        },
        orderBy: {
          jelCode: {
            code: "asc" as const,
          },
        },
      },
      representativePublications: {
        orderBy: [{ year: "desc" as const }, { createdAt: "asc" as const }],
      },
      documents: {
        where: {
          active: true,
          deletedAt: null,
        },
        select: {
          id: true,
          documentType: true,
          originalFilename: true,
          mimeType: true,
          checksum: true,
          uploadedAt: true,
          active: true,
        },
        orderBy: {
          uploadedAt: "desc" as const,
        },
      },
      reviewedBy: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
      reviewer: {
        select: {
          id: true,
          active: true,
          blacklisted: true,
        },
      },
    };
  }
}

function applicantName(account: {
  firstName: string | null;
  lastName: string | null;
}) {
  const firstName = account.firstName?.trim() ?? "";
  const lastName = account.lastName?.trim() ?? "";
  return { firstName, lastName, fullName: `${firstName} ${lastName}`.trim() };
}

function cleanOptional(value: string) {
  const cleaned = value.trim();
  return cleaned || null;
}

function cleanArray(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function sanitizeFilename(filename: string) {
  const safe = filename
    .replace(/[^\w.\- ()]/g, "_")
    .replace(/\s+/g, " ")
    .trim();

  return (safe || "cv").slice(0, 180);
}

function uploadSigningOptions() {
  return {
    expiresIn: 900,
    signableHeaders: new Set([
      "content-type",
      "x-amz-checksum-sha256",
      "x-amz-meta-sha256",
    ]),
    unhoistableHeaders: new Set(["x-amz-checksum-sha256", "x-amz-meta-sha256"]),
  };
}

function checksumHeader(checksum: string) {
  return Buffer.from(checksum, "hex").toString("base64");
}

function serializeApplicationDocument<
  T extends {
    sizeBytes: bigint;
  },
>(document: T) {
  return {
    ...document,
    sizeBytes: Number(document.sizeBytes),
  };
}
