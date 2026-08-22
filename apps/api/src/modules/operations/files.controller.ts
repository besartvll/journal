import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { HeadObjectCommandOutput } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { FileVisibility, Prisma } from "@prisma/client";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Min,
  Max,
  Matches,
} from "class-validator";
import { randomUUID } from "node:crypto";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { StorageService } from "../../storage/storage.service";

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;
const PENDING_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;

const authorUploadCategories = [
  "ANONYMOUS_MANUSCRIPT",
  "TITLE_PAGE",
  "ANONYMOUS_SUPPLEMENTARY",
  "IDENTIFYING_SUPPLEMENTARY",
  "COVER_LETTER",
  "OTHER_EDITORIAL_FILE",
] as const;

const reviewerCategories = [
  "ANONYMOUS_MANUSCRIPT",
  "ANONYMOUS_SUPPLEMENTARY",
] as const;

const singletonAuthorCategories = new Set([
  "ANONYMOUS_MANUSCRIPT",
  "TITLE_PAGE",
  "COVER_LETTER",
]);

const allowedUploadMimeTypes = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

class InitiateUploadDto {
  @IsUUID()
  versionId!: string;

  @IsString()
  filename!: string;

  @IsString()
  mimeType!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_UPLOAD_BYTES)
  sizeBytes!: number;

  @IsString()
  @IsIn(authorUploadCategories)
  category!: (typeof authorUploadCategories)[number];

  @IsString()
  @Matches(SHA256_PATTERN)
  checksum!: string;
}

class FinalizeUploadDto {
  @IsString()
  @Matches(SHA256_PATTERN)
  checksum!: string;

  @IsBoolean()
  metadataSanitizationConfirmed!: boolean;
}

class ReviewerUploadDto {
  @IsString()
  filename!: string;

  @IsString()
  mimeType!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_UPLOAD_BYTES)
  sizeBytes!: number;

  @IsString()
  @Matches(SHA256_PATTERN)
  checksum!: string;
}

@ApiBearerAuth()
@ApiTags("files")
@Controller("files")
export class FilesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  @Post("reviewer-assignment/:assignmentId/initiate-upload")
  @Permissions(PERMISSIONS.reviewsSubmit)
  async initiateReviewerUpload(
    @Param("assignmentId") assignmentId: string,
    @Body() dto: ReviewerUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    const assignment = await this.assertReviewerCanUpload(assignmentId, user);
    await this.cleanupStalePendingUploads(assignment.manuscriptId);
    if (!allowedUploadMimeTypes.has(dto.mimeType)) {
      throw new BadRequestException("Unsupported review attachment type");
    }
    const safeName = sanitizeDownloadName(dto.filename);
    const objectId = randomUUID();
    const storagePath = `manuscripts/${assignment.manuscriptId}/${assignment.versionId}/reviews/${objectId}-${safeName}`;
    const file = await this.prisma.manuscriptFile.create({
      data: {
        manuscriptId: assignment.manuscriptId,
        versionId: assignment.versionId,
        originalFilename: safeName,
        generatedStorageFilename: `${objectId}-${safeName}`,
        mimeType: dto.mimeType,
        sizeBytes: BigInt(dto.sizeBytes),
        checksum: dto.checksum.toLowerCase(),
        uploadedById: user.sub,
        category: "REVIEWER_ATTACHMENT",
        visibility: "EDITOR_ONLY",
        storagePath,
        processingStatus: "PENDING_UPLOAD",
        metadata: { assignmentId },
      },
    });
    const uploadUrl = await getSignedUrl(
      this.s3Client(),
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: storagePath,
        ContentType: dto.mimeType,
        Metadata: { sha256: dto.checksum.toLowerCase() },
        ChecksumSHA256: checksumHeader(dto.checksum),
      }),
      uploadSigningOptions(),
    );
    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "review.attachment_upload_initiated",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId: assignment.manuscriptId,
      versionId: assignment.versionId,
      newValues: { assignmentId, sizeBytes: dto.sizeBytes },
    });
    return {
      file: serializeFile(file),
      uploadUrl,
      headers: {
        "Content-Type": dto.mimeType,
        "x-amz-meta-sha256": dto.checksum.toLowerCase(),
        "x-amz-checksum-sha256": checksumHeader(dto.checksum),
      },
    };
  }

  @Post("manuscript/:manuscriptId/initiate-upload")
  @Permissions(PERMISSIONS.manuscriptsUpdateMetadata)
  async initiateUpload(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: InitiateUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    const manuscript = await this.assertAuthorCanUpload(
      manuscriptId,
      dto.versionId,
      user,
    );
    await this.cleanupStalePendingUploads(manuscriptId);
    if (!allowedUploadMimeTypes.has(dto.mimeType)) {
      throw new BadRequestException("Unsupported manuscript file type");
    }
    const safeName = sanitizeDownloadName(dto.filename);
    const objectId = randomUUID();
    const storagePath = `manuscripts/${manuscriptId}/${dto.versionId}/${objectId}-${safeName}`;
    const file = await this.prisma.manuscriptFile.create({
      data: {
        manuscriptId,
        versionId: dto.versionId,
        originalFilename: safeName,
        generatedStorageFilename: `${objectId}-${safeName}`,
        mimeType: dto.mimeType,
        sizeBytes: BigInt(dto.sizeBytes),
        checksum: dto.checksum.toLowerCase(),
        uploadedById: user.sub,
        category: dto.category,
        visibility: "AUTHOR_VISIBLE",
        storagePath,
        processingStatus: "PENDING_UPLOAD",
      },
    });
    const uploadUrl = await getSignedUrl(
      this.s3Client(),
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: storagePath,
        ContentType: dto.mimeType,
        Metadata: { sha256: dto.checksum.toLowerCase() },
        ChecksumSHA256: checksumHeader(dto.checksum),
      }),
      uploadSigningOptions(),
    );
    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "file.upload_initiated",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId,
      versionId: dto.versionId,
      newValues: { category: dto.category, sizeBytes: dto.sizeBytes },
    });
    return {
      file: serializeFile(file),
      uploadUrl,
      headers: {
        "Content-Type": dto.mimeType,
        "x-amz-meta-sha256": dto.checksum.toLowerCase(),
        "x-amz-checksum-sha256": checksumHeader(dto.checksum),
      },
      manuscript: { id: manuscript.id },
    };
  }

  @Post(":id/finalize-upload")
  @Permissions(PERMISSIONS.manuscriptsUpdateMetadata, PERMISSIONS.reviewsSubmit)
  async finalizeUpload(
    @Param("id") id: string,
    @Body() dto: FinalizeUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    const file = await this.prisma.manuscriptFile.findFirst({
      where: { id, active: true, uploadedById: user.sub },
    });
    if (!file) throw new NotFoundException("File not found");
    if (file.category === "REVIEWER_ATTACHMENT") {
      await this.assertReviewerCanUploadForFile(file, user);
    } else {
      await this.assertAuthorCanUpload(
        file.manuscriptId,
        file.versionId ?? "",
        user,
      );
    }
    if (file.processingStatus !== "PENDING_UPLOAD") {
      throw new ConflictException("File upload has already been finalized");
    }
    let object: HeadObjectCommandOutput;
    try {
      object = await this.storage.headObject(file.storagePath);
    } catch {
      throw new BadRequestException("Uploaded object could not be verified");
    }
    if (
      object.ContentLength !== undefined &&
      BigInt(object.ContentLength) !== file.sizeBytes
    ) {
      throw new BadRequestException("Uploaded file size does not match");
    }
    if (object.ContentType && object.ContentType !== file.mimeType) {
      throw new BadRequestException("Uploaded file type does not match");
    }
    if (
      dto.checksum.toLowerCase() !== file.checksum.toLowerCase() ||
      object.Metadata?.sha256?.toLowerCase() !== file.checksum.toLowerCase()
    ) {
      throw new BadRequestException(
        "Uploaded file checksum could not be verified",
      );
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const finalized = await tx.manuscriptFile.update({
        where: { id: file.id },
        data: {
          checksum: file.checksum.toLowerCase(),
          processingStatus: "UPLOADED",
          metadataSanitizedAt:
            file.category === "REVIEWER_ATTACHMENT" &&
            dto.metadataSanitizationConfirmed
              ? new Date()
              : undefined,
          metadataSanitizationNote:
            file.category === "REVIEWER_ATTACHMENT"
              ? dto.metadataSanitizationConfirmed
                ? "Reviewer confirmed that the attachment contains no identifying metadata."
                : "Reviewer attachment requires editorial metadata review."
              : dto.metadataSanitizationConfirmed
                ? "Author confirmed removal of identifying document metadata; editorial verification remains required."
                : "Editorial metadata sanitation review required.",
        },
      });

      if (
        file.category !== "REVIEWER_ATTACHMENT" &&
        file.versionId
      ) {
        if (singletonAuthorCategories.has(file.category)) {
          const supersededLinks = await tx.manuscriptVersionFile.findMany({
            where: {
              manuscriptVersionId: file.versionId,
              manuscriptFileId: { not: file.id },
              manuscriptFile: {
                category: file.category,
              },
            },
            select: { id: true },
          });

          if (supersededLinks.length > 0) {
            await tx.manuscriptVersionFile.deleteMany({
              where: {
                id: { in: supersededLinks.map((link) => link.id) },
              },
            });
          }
        }

        await tx.manuscriptVersionFile.upsert({
          where: {
            manuscriptVersionId_manuscriptFileId: {
              manuscriptVersionId: file.versionId,
              manuscriptFileId: file.id,
            },
          },
          update: { inherited: false },
          create: {
            manuscriptVersionId: file.versionId,
            manuscriptFileId: file.id,
            inherited: false,
          },
        });
      }

      return finalized;
    });
    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "file.upload_finalized",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId: file.manuscriptId,
      versionId: file.versionId,
      newValues: { processingStatus: "UPLOADED" },
    });
    return serializeFile(updated);
  }

  @Get("manuscript/:manuscriptId")
  @Permissions(
    PERMISSIONS.manuscriptsReadOwn,
    PERMISSIONS.manuscriptsReadAssigned,
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.productionView,
  )
  async list(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    await this.assertManuscriptAccess(manuscriptId, user);
    await this.cleanupStalePendingUploads(manuscriptId);

    const manuscript = await this.prisma.manuscript.findUnique({
      where: { id: manuscriptId },
      select: { currentVersionId: true },
    });
    if (!manuscript) throw new NotFoundException("Manuscript not found");

    let effectiveVersionId = manuscript.currentVersionId;
    if (user.activeRoleKey === ROLE_KEYS.reviewer) {
      const assignment = await this.prisma.reviewerAssignment.findFirst({
        where: {
          manuscriptId,
          reviewer: { userId: user.sub },
          active: true,
          invitationResponse: "ACCEPTED",
          confidentialityAgreementAccepted: true,
          status: {
            in: [
              "ACCEPTED",
              "REVIEW_IN_PROGRESS",
              "DUE_SOON",
              "OVERDUE",
              "SUBMITTED",
              "COMPLETED",
            ],
          },
        },
        orderBy: { invitationSentAt: "desc" },
        select: { versionId: true },
      });
      effectiveVersionId = assignment?.versionId ?? effectiveVersionId;
    }

    const effectiveVersionLinks = effectiveVersionId
      ? await this.prisma.manuscriptVersionFile.findMany({
          where: { manuscriptVersionId: effectiveVersionId },
          select: { manuscriptFileId: true },
        })
      : [];
    const effectiveFileIds = effectiveVersionLinks.map(
      (link) => link.manuscriptFileId,
    );

    return this.prisma.manuscriptFile
      .findMany({
        where: {
          manuscriptId,
          active: true,
          deletedAt: null,
          processingStatus: { not: "PENDING_UPLOAD" },
          visibility: { in: this.allowedVisibilities(user) },
          ...(effectiveVersionId
            ? effectiveFileIds.length > 0
              ? { id: { in: effectiveFileIds } }
              : { versionId: effectiveVersionId }
            : {}),
          ...(user.activeRoleKey === ROLE_KEYS.reviewer
            ? {
                category: { in: [...reviewerCategories] },
                processingStatus: "APPROVED" as const,
                reviewerApprovedAt: { not: null },
              }
            : {}),
          ...(user.activeRoleKey === ROLE_KEYS.author
            ? {
                category: {
                  notIn: [
                    "REVIEWER_ATTACHMENT",
                    "SIMILARITY_REPORT",
                  ] as never[],
                },
              }
            : {}),
        },
        orderBy: { uploadedAt: "desc" },
      })
      .then((files) =>
        user.activeRoleKey === ROLE_KEYS.reviewer
          ? files.map(serializeReviewerFile)
          : files.map(serializeFile),
      );
  }

  @Get(":id/signed-url")
  @Permissions(
    PERMISSIONS.manuscriptsReadOwn,
    PERMISSIONS.manuscriptsReadAssigned,
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.productionView,
  )
  async signedUrl(
    @Param("id") id: string,
    @CurrentUser() user: RequestUser,
    @Query("downloadName") downloadName?: string,
  ) {
    const file = await this.prisma.manuscriptFile.findFirst({
      where: {
        id,
        active: true,
        visibility: { in: this.allowedVisibilities(user) },
      },
    });
    if (!file) throw new NotFoundException("File not found");
    await this.assertManuscriptAccess(
      file.manuscriptId,
      user,
      file.versionId ?? undefined,
    );
    if (
      user.activeRoleKey === ROLE_KEYS.reviewer &&
      (!reviewerCategories.includes(file.category as never) ||
        file.processingStatus !== "APPROVED" ||
        !file.reviewerApprovedAt)
    ) {
      throw new NotFoundException("File not found");
    }

    const filename =
      user.activeRoleKey === ROLE_KEYS.reviewer
        ? reviewerDownloadName(file)
        : sanitizeDownloadName(downloadName ?? file.originalFilename);
    const command = new GetObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: file.storagePath,
      ResponseContentDisposition: `attachment; filename="${filename}"`,
    });
    const url = await getSignedUrl(this.s3Client(), command, {
      expiresIn: 300,
    });
    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "file.secure_access",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId: file.manuscriptId,
      versionId: file.versionId,
      metadata: { category: file.category },
    });
    return { url, expiresIn: 300 };
  }

  private async assertManuscriptAccess(
    manuscriptId: string,
    user: RequestUser,
    versionId?: string,
  ) {
    const access: Prisma.ManuscriptWhereInput[] = [];
    if (user.permissions.includes(PERMISSIONS.manuscriptsReadAll)) {
      access.push(
        user.roleKeys.includes(ROLE_KEYS.systemAdministrator) ||
          !user.journalIds.length
          ? {}
          : { journalId: { in: user.journalIds } },
      );
    }
    if (user.permissions.includes(PERMISSIONS.manuscriptsReadOwn)) {
      access.push(
        { createdById: user.sub },
        { authors: { some: { author: { userId: user.sub } } } },
      );
    }
    if (user.permissions.includes(PERMISSIONS.manuscriptsReadAssigned)) {
      access.push(
        { editorAssignments: { some: { editorId: user.sub, active: true } } },
        {
          reviewerAssignments: {
            some: {
              reviewer: { userId: user.sub },
              active: true,
              invitationResponse: "ACCEPTED",
              confidentialityAgreementAccepted: true,
              status: {
                in: [
                  "ACCEPTED",
                  "REVIEW_IN_PROGRESS",
                  "DUE_SOON",
                  "OVERDUE",
                  "SUBMITTED",
                  "COMPLETED",
                ],
              },
              ...(versionId ? { versionId } : {}),
            },
          },
        },
      );
    }
    if (user.permissions.includes(PERMISSIONS.productionView)) {
      access.push({
        journalId: user.journalIds.length ? { in: user.journalIds } : undefined,
        status: {
          in: [
            "ACCEPTED",
            "IN_COPYEDITING",
            "PROOFS_SENT",
            "PROOF_CORRECTIONS_RECEIVED",
            "READY_FOR_PUBLICATION",
            "PUBLISHED",
          ],
        },
      });
    }
    const manuscript = await this.prisma.manuscript.findFirst({
      where: {
        id: manuscriptId,
        deletedAt: null,
        OR: access.length
          ? access
          : [{ id: "00000000-0000-0000-0000-000000000000" }],
      },
      select: { id: true },
    });
    if (!manuscript) throw new NotFoundException("Manuscript not found");
  }

  private allowedVisibilities(user: RequestUser): FileVisibility[] {
    if (user.activeRoleKey === ROLE_KEYS.reviewer) {
      return ["REVIEWER_VISIBLE", "PUBLIC"];
    }
    if (user.activeRoleKey === ROLE_KEYS.author) {
      return ["AUTHOR_VISIBLE", "REVIEWER_VISIBLE", "PUBLIC"];
    }
    if (user.activeRoleKey === ROLE_KEYS.productionEditor) {
      return ["PRODUCTION_ONLY", "PUBLIC"];
    }
    if (user.permissions.includes(PERMISSIONS.manuscriptsReadAll)) {
      return [
        "AUTHOR_VISIBLE",
        "REVIEWER_VISIBLE",
        "EDITOR_ONLY",
        "PRODUCTION_ONLY",
        "PUBLIC",
      ];
    }
    if (user.permissions.includes(PERMISSIONS.productionView)) {
      return ["PRODUCTION_ONLY", "PUBLIC"];
    }
    if (user.permissions.includes(PERMISSIONS.manuscriptsReadOwn)) {
      return ["AUTHOR_VISIBLE", "PUBLIC"];
    }
    return ["AUTHOR_VISIBLE", "REVIEWER_VISIBLE", "EDITOR_ONLY", "PUBLIC"];
  }

  private async assertAuthorCanUpload(
    manuscriptId: string,
    versionId: string,
    user: RequestUser,
  ) {
    if (user.activeRoleKey !== ROLE_KEYS.author) {
      throw new NotFoundException("Manuscript not found");
    }
    const manuscript = await this.prisma.manuscript.findFirst({
      where: {
        id: manuscriptId,
        currentVersionId: versionId,
        status: { in: ["DRAFT", "RETURNED_FOR_TECHNICAL_CORRECTIONS"] },
        deletedAt: null,
        OR: [
          { createdById: user.sub },
          { authors: { some: { author: { userId: user.sub } } } },
        ],
      },
      select: { id: true },
    });
    if (!manuscript) throw new NotFoundException("Manuscript not found");
    return manuscript;
  }

  private async assertReviewerCanUpload(
    assignmentId: string,
    user: RequestUser,
  ) {
    if (user.activeRoleKey !== ROLE_KEYS.reviewer) {
      throw new NotFoundException("Reviewer assignment not found");
    }
    const assignment = await this.prisma.reviewerAssignment.findFirst({
      where: {
        id: assignmentId,
        active: true,
        invitationResponse: "ACCEPTED",
        confidentialityAgreementAccepted: true,
        status: { in: ["REVIEW_IN_PROGRESS", "DUE_SOON", "OVERDUE"] },
        reviewer: { userId: user.sub, active: true },
        manuscript: { status: "UNDER_REVIEW", deletedAt: null },
      },
      select: { id: true, manuscriptId: true, versionId: true },
    });
    if (!assignment) {
      throw new NotFoundException("Reviewer assignment not found");
    }
    return assignment;
  }

  private async assertReviewerCanUploadForFile(
    file: {
      manuscriptId: string;
      versionId: string | null;
      metadata: Prisma.JsonValue | null;
    },
    user: RequestUser,
  ) {
    const assignmentId =
      file.metadata &&
      typeof file.metadata === "object" &&
      !Array.isArray(file.metadata) &&
      "assignmentId" in file.metadata
        ? String(file.metadata.assignmentId)
        : "";
    const assignment = await this.assertReviewerCanUpload(assignmentId, user);
    if (
      assignment.manuscriptId !== file.manuscriptId ||
      assignment.versionId !== file.versionId
    ) {
      throw new NotFoundException("Reviewer assignment not found");
    }
  }

  private async cleanupStalePendingUploads(manuscriptId: string) {
    const cutoff = new Date(Date.now() - PENDING_UPLOAD_TTL_MS);
    const staleFiles = await this.prisma.manuscriptFile.findMany({
      where: {
        manuscriptId,
        processingStatus: "PENDING_UPLOAD",
        uploadedAt: { lt: cutoff },
      },
      select: {
        id: true,
        storagePath: true,
      },
    });

    for (const staleFile of staleFiles) {
      try {
        await this.storage.deleteObject(staleFile.storagePath);
      } catch {
        // Keep the database record so cleanup can retry later if storage is unavailable.
        continue;
      }

      await this.prisma.manuscriptFile.deleteMany({
        where: {
          id: staleFile.id,
          processingStatus: "PENDING_UPLOAD",
          uploadedAt: { lt: cutoff },
        },
      });
    }
  }

  private s3Client() {
    return new S3Client({
      region: process.env.S3_REGION,
      endpoint: process.env.S3_ENDPOINT,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY ?? "",
        secretAccessKey: process.env.S3_SECRET_KEY ?? "",
      },
    });
  }
}

function sanitizeDownloadName(filename: string) {
  const safe = filename
    .replace(/[\r\n"]/g, "")
    .replace(/[<>:/\\|?*]/g, "-")
    .trim();
  return (safe || "download").slice(0, 180);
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

function serializeFile<T extends { sizeBytes: bigint }>(file: T) {
  return { ...file, sizeBytes: Number(file.sizeBytes) };
}

function serializeReviewerFile(file: {
  id: string;
  category: string;
  mimeType: string;
  sizeBytes: bigint;
  uploadedAt: Date;
}) {
  return {
    id: file.id,
    category: file.category,
    mimeType: file.mimeType,
    sizeBytes: Number(file.sizeBytes),
    uploadedAt: file.uploadedAt,
    downloadName: reviewerDownloadName(file),
  };
}

function reviewerDownloadName(file: {
  id: string;
  category: string;
  mimeType: string;
}) {
  const extension = safeExtension(file.mimeType);
  return file.category === "ANONYMOUS_MANUSCRIPT"
    ? `manuscript${extension}`
    : `supplementary-file-${file.id.slice(0, 8)}${extension}`;
}

function safeExtension(mimeType: string) {
  const extensions: Record<string, string> = {
    "application/pdf": ".pdf",
    "application/msword": ".doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      ".docx",
    "text/plain": ".txt",
  };
  return extensions[mimeType] ?? ".bin";
}

