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
  "REVISED_MANUSCRIPT",
  "AUTHOR_RESPONSE_LETTER",
  "MARKED_REVISION",
  "CLEAN_REVISION",
] as const;

const reviewerCategories = [
  "ANONYMOUS_MANUSCRIPT",
  "ANONYMOUS_SUPPLEMENTARY",
  "CLEAN_REVISION",
] as const;

const singletonAuthorCategories = new Set([
  "ANONYMOUS_MANUSCRIPT",
  "TITLE_PAGE",
  "COVER_LETTER",
  "REVISED_MANUSCRIPT",
  "AUTHOR_RESPONSE_LETTER",
  "MARKED_REVISION",
  "CLEAN_REVISION",
]);

const revisionAuthorCategories = new Set([
  "REVISED_MANUSCRIPT",
  "AUTHOR_RESPONSE_LETTER",
  "MARKED_REVISION",
  "CLEAN_REVISION",
]);

const allowedUploadMimeTypes = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

const copyeditedUploadMimeTypes = new Set([
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const typesetUploadMimeTypes = new Set([
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const proofreadUploadMimeTypes = new Set([
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const proofUploadMimeTypes = new Set(["application/pdf"]);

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

class ProductionUploadDto {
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

class FinalizeProductionUploadDto {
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

  @Post("production/manuscript/:manuscriptId/initiate-proofread-upload")
  @Permissions(PERMISSIONS.productionManage)
  async initiateProofreadUpload(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: ProductionUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    const production = await this.assertProductionCanUploadProofread(
      manuscriptId,
      user,
    );

    await this.cleanupStalePendingUploads(manuscriptId);

    if (!proofreadUploadMimeTypes.has(dto.mimeType)) {
      throw new BadRequestException(
        "The proofreading manuscript must be uploaded as a DOC or DOCX file.",
      );
    }

    const safeName = sanitizeDownloadName(dto.filename);
    const objectId = randomUUID();
    const storagePath = `manuscripts/${manuscriptId}/${production.versionId}/production/proofreading/${objectId}-${safeName}`;

    const file = await this.prisma.manuscriptFile.create({
      data: {
        manuscriptId,
        versionId: production.versionId,
        originalFilename: safeName,
        generatedStorageFilename: `${objectId}-${safeName}`,
        mimeType: dto.mimeType,
        sizeBytes: BigInt(dto.sizeBytes),
        checksum: dto.checksum.toLowerCase(),
        uploadedById: user.sub,
        category: "PROOFREAD_MANUSCRIPT",
        visibility: "PRODUCTION_ONLY",
        storagePath,
        processingStatus: "PENDING_UPLOAD",
        metadata: {
          productionRecordId: production.id,
          productionStage: "PROOFREADING",
          typesetFileId: production.typesetFileId,
        },
      },
    });

    await this.prisma.productionRecord.updateMany({
      where: {
        id: production.id,
        manuscriptId,
        status: "PROOFREADING",
        proofreadingStartedAt: null,
      },
      data: {
        proofreadingStartedAt: new Date(),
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

    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "production.proofread_upload_initiated",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId,
      versionId: production.versionId,
      newValues: {
        productionRecordId: production.id,
        typesetFileId: production.typesetFileId,
        category: "PROOFREAD_MANUSCRIPT",
        sizeBytes: dto.sizeBytes,
      },
    });

    return {
      file: serializeFile(file),
      uploadUrl,
      headers: {
        "Content-Type": dto.mimeType,
        "x-amz-meta-sha256": dto.checksum.toLowerCase(),
        "x-amz-checksum-sha256": checksumHeader(dto.checksum),
      },
      productionRecordId: production.id,
    };
  }
  @Post("production/manuscript/:manuscriptId/initiate-proof-upload")
  @Permissions(PERMISSIONS.productionManage)
  async initiateProofUpload(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: ProductionUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    const production = await this.assertProductionCanUploadProof(
      manuscriptId,
      user,
    );

    await this.cleanupStalePendingUploads(manuscriptId);

    if (!proofUploadMimeTypes.has(dto.mimeType)) {
      throw new BadRequestException(
        "The selected file type is not supported for proof preparation. Please upload a PDF file.",
      );
    }

    const safeName = sanitizeDownloadName(dto.filename);
    const objectId = randomUUID();
    const storagePath = `manuscripts/${manuscriptId}/${production.versionId}/production/proofs/${objectId}-${safeName}`;

    const file = await this.prisma.manuscriptFile.create({
      data: {
        manuscriptId,
        versionId: production.versionId,
        originalFilename: safeName,
        generatedStorageFilename: `${objectId}-${safeName}`,
        mimeType: dto.mimeType,
        sizeBytes: BigInt(dto.sizeBytes),
        checksum: dto.checksum.toLowerCase(),
        uploadedById: user.sub,
        category: "PROOF",
        visibility: "PRODUCTION_ONLY",
        storagePath,
        processingStatus: "PENDING_UPLOAD",
        metadata: {
          productionRecordId: production.id,
          productionStage: "PROOF_PREPARATION",
          typesetFileId: production.typesetFileId,
          proofreadFileId: production.proofreadFileId,
        },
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

    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "production.proof_upload_initiated",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId,
      versionId: production.versionId,
      newValues: {
        productionRecordId: production.id,
        typesetFileId: production.typesetFileId,
        category: "PROOF",
        sizeBytes: dto.sizeBytes,
      },
    });

    return {
      file: serializeFile(file),
      uploadUrl,
      headers: {
        "Content-Type": dto.mimeType,
        "x-amz-meta-sha256": dto.checksum.toLowerCase(),
        "x-amz-checksum-sha256": checksumHeader(dto.checksum),
      },
      productionRecordId: production.id,
    };
  }

  @Post(
    "production/manuscript/:manuscriptId/initiate-author-annotated-proof-upload",
  )
  @Permissions(PERMISSIONS.manuscriptsSubmit)
  async initiateAuthorAnnotatedProofUpload(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: ProductionUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    const production = await this.assertAuthorCanUploadAnnotatedProof(
      manuscriptId,
      user,
    );

    await this.cleanupStalePendingUploads(manuscriptId);

    if (!proofUploadMimeTypes.has(dto.mimeType)) {
      throw new BadRequestException(
        "The annotated proof must be uploaded as a PDF file.",
      );
    }

    const safeName = sanitizeDownloadName(dto.filename);
    const objectId = randomUUID();
    const storagePath = `manuscripts/${manuscriptId}/${production.versionId}/production/author-annotated-proofs/${objectId}-${safeName}`;

    const file = await this.prisma.manuscriptFile.create({
      data: {
        manuscriptId,
        versionId: production.versionId,
        originalFilename: safeName,
        generatedStorageFilename: `${objectId}-${safeName}`,
        mimeType: dto.mimeType,
        sizeBytes: BigInt(dto.sizeBytes),
        checksum: dto.checksum.toLowerCase(),
        uploadedById: user.sub,
        category: "AUTHOR_ANNOTATED_PROOF",
        visibility: "PRODUCTION_ONLY",
        storagePath,
        processingStatus: "PENDING_UPLOAD",
        metadata: {
          productionRecordId: production.id,
          productionStage: "AUTHOR_PROOF_REVIEW",
          sourceProofFileId: production.proofFileId,
        },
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

    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "production.author_annotated_proof_upload_initiated",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId,
      versionId: production.versionId,
      newValues: {
        productionRecordId: production.id,
        sourceProofFileId: production.proofFileId,
        category: "AUTHOR_ANNOTATED_PROOF",
        sizeBytes: dto.sizeBytes,
      },
    });

    return {
      file: serializeFile(file),
      uploadUrl,
      headers: {
        "Content-Type": dto.mimeType,
        "x-amz-meta-sha256": dto.checksum.toLowerCase(),
        "x-amz-checksum-sha256": checksumHeader(dto.checksum),
      },
      productionRecordId: production.id,
    };
  }
  @Post("production/manuscript/:manuscriptId/initiate-copyedited-upload")
  @Permissions(PERMISSIONS.productionManage)
  async initiateCopyeditedUpload(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: ProductionUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    const production = await this.assertProductionCanUploadCopyedited(
      manuscriptId,
      user,
    );

    await this.cleanupStalePendingUploads(manuscriptId);

    if (!copyeditedUploadMimeTypes.has(dto.mimeType)) {
      throw new BadRequestException(
        "The selected file type is not supported for copyediting. Please upload a DOC or DOCX file.",
      );
    }

    const safeName = sanitizeDownloadName(dto.filename);
    const objectId = randomUUID();
    const storagePath = `manuscripts/${manuscriptId}/${production.versionId}/production/copyediting/${objectId}-${safeName}`;

    const file = await this.prisma.manuscriptFile.create({
      data: {
        manuscriptId,
        versionId: production.versionId,
        originalFilename: safeName,
        generatedStorageFilename: `${objectId}-${safeName}`,
        mimeType: dto.mimeType,
        sizeBytes: BigInt(dto.sizeBytes),
        checksum: dto.checksum.toLowerCase(),
        uploadedById: user.sub,
        category: "COPYEDITED_MANUSCRIPT",
        visibility: "PRODUCTION_ONLY",
        storagePath,
        processingStatus: "PENDING_UPLOAD",
        metadata: {
          productionRecordId: production.id,
          productionStage: "COPYEDITING",
        },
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

    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "production.copyedited_upload_initiated",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId,
      versionId: production.versionId,
      newValues: {
        productionRecordId: production.id,
        category: "COPYEDITED_MANUSCRIPT",
        sizeBytes: dto.sizeBytes,
      },
    });

    return {
      file: serializeFile(file),
      uploadUrl,
      headers: {
        "Content-Type": dto.mimeType,
        "x-amz-meta-sha256": dto.checksum.toLowerCase(),
        "x-amz-checksum-sha256": checksumHeader(dto.checksum),
      },
      productionRecordId: production.id,
    };
  }

  @Post("production/manuscript/:manuscriptId/initiate-typeset-upload")
  @Permissions(PERMISSIONS.productionManage)
  async initiateTypesetUpload(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: ProductionUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    const production = await this.assertProductionCanUploadTypeset(
      manuscriptId,
      user,
    );

    await this.cleanupStalePendingUploads(manuscriptId);

    if (!typesetUploadMimeTypes.has(dto.mimeType)) {
      throw new BadRequestException(
        "The selected file type is not supported for technical formatting. Please upload a DOC or DOCX file.",
      );
    }

    const safeName = sanitizeDownloadName(dto.filename);
    const objectId = randomUUID();
    const storagePath = `manuscripts/${manuscriptId}/${production.versionId}/production/typesetting/${objectId}-${safeName}`;

    const file = await this.prisma.$transaction(async (tx) => {
      const created = await tx.manuscriptFile.create({
        data: {
          manuscriptId,
          versionId: production.versionId,
          originalFilename: safeName,
          generatedStorageFilename: `${objectId}-${safeName}`,
          mimeType: dto.mimeType,
          sizeBytes: BigInt(dto.sizeBytes),
          checksum: dto.checksum.toLowerCase(),
          uploadedById: user.sub,
          category: "TYPESET_MANUSCRIPT",
          visibility: "PRODUCTION_ONLY",
          storagePath,
          processingStatus: "PENDING_UPLOAD",
          metadata: {
            productionRecordId: production.id,
            productionStage: "TYPESETTING",
            copyeditedFileId: production.copyeditedFileId,
          },
        },
      });

      const started = await tx.productionRecord.updateMany({
        where: {
          id: production.id,
          manuscriptId,
          status: "TYPESETTING",
          copyeditedFileId: production.copyeditedFileId,
          typesettingStartedAt: null,
        },
        data: {
          typesettingStartedAt: new Date(),
        },
      });

      if (started.count > 1) {
        throw new ConflictException(
          "The technical formatting stage could not be initialized safely.",
        );
      }

      return created;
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

    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "production.typeset_upload_initiated",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId,
      versionId: production.versionId,
      newValues: {
        productionRecordId: production.id,
        sourceCopyeditedFileId: production.copyeditedFileId,
        category: "TYPESET_MANUSCRIPT",
        sizeBytes: dto.sizeBytes,
      },
    });

    return {
      file: serializeFile(file),
      uploadUrl,
      headers: {
        "Content-Type": dto.mimeType,
        "x-amz-meta-sha256": dto.checksum.toLowerCase(),
        "x-amz-checksum-sha256": checksumHeader(dto.checksum),
      },
      productionRecordId: production.id,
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

    if (
      revisionAuthorCategories.has(dto.category) &&
      !manuscript.revisionDraft
    ) {
      throw new BadRequestException(
        "Revision files can only be uploaded to an active revision draft",
      );
    }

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

      if (file.category !== "REVIEWER_ATTACHMENT" && file.versionId) {
        if (singletonAuthorCategories.has(file.category)) {
          const supersededLinks = await tx.manuscriptVersionFile.findMany({
            where: {
              manuscriptVersionId: file.versionId,
              manuscriptFileId: { not: file.id },
              manuscriptFile: {
                category: file.category,
              },
            },
            select: {
              id: true,
              manuscriptFileId: true,
            },
          });

          if (supersededLinks.length > 0) {
            const supersededFileIds = supersededLinks.map(
              (link) => link.manuscriptFileId,
            );

            await tx.manuscriptVersionFile.deleteMany({
              where: {
                id: { in: supersededLinks.map((link) => link.id) },
              },
            });

            await tx.manuscriptFile.updateMany({
              where: {
                id: { in: supersededFileIds },
                active: true,
              },
              data: {
                active: false,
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

  @Post("production/:id/finalize-proofread-upload")
  @Permissions(PERMISSIONS.productionManage)
  async finalizeProofreadUpload(
    @Param("id") id: string,
    @Body() dto: FinalizeProductionUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    const file = await this.prisma.manuscriptFile.findFirst({
      where: {
        id,
        active: true,
        uploadedById: user.sub,
        category: "PROOFREAD_MANUSCRIPT",
      },
    });

    if (!file) {
      throw new NotFoundException(
        "The proofreading manuscript could not be found or is no longer available.",
      );
    }

    const production = await this.assertProductionCanUploadProofread(
      file.manuscriptId,
      user,
    );

    const productionRecordId =
      file.metadata &&
      typeof file.metadata === "object" &&
      !Array.isArray(file.metadata) &&
      "productionRecordId" in file.metadata
        ? String(file.metadata.productionRecordId)
        : "";

    if (productionRecordId !== production.id) {
      throw new NotFoundException(
        "The proofreading manuscript could not be found or is no longer available.",
      );
    }

    if (file.versionId !== production.versionId) {
      throw new ConflictException(
        "The proofreading manuscript does not belong to the accepted version currently in production.",
      );
    }

    if (file.processingStatus !== "PENDING_UPLOAD") {
      throw new ConflictException(
        "This proofreading manuscript upload has already been finalized.",
      );
    }

    let object: HeadObjectCommandOutput;

    try {
      object = await this.storage.headObject(file.storagePath);
    } catch {
      throw new BadRequestException(
        "The uploaded proofreading manuscript could not be verified in storage. Please upload the file again.",
      );
    }

    if (
      object.ContentLength !== undefined &&
      BigInt(object.ContentLength) !== file.sizeBytes
    ) {
      throw new BadRequestException(
        "The uploaded proofreading manuscript file size does not match the expected file size.",
      );
    }

    if (object.ContentType && object.ContentType !== file.mimeType) {
      throw new BadRequestException(
        "The uploaded proofreading manuscript file type does not match the file type specified during upload.",
      );
    }

    if (
      dto.checksum.toLowerCase() !== file.checksum.toLowerCase() ||
      object.Metadata?.sha256?.toLowerCase() !== file.checksum.toLowerCase()
    ) {
      throw new BadRequestException(
        "The uploaded proofreading manuscript failed integrity verification. Please upload the file again.",
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const finalized = await tx.manuscriptFile.update({
        where: {
          id: file.id,
        },
        data: {
          checksum: file.checksum.toLowerCase(),
          processingStatus: "UPLOADED",
          metadataSanitizationNote:
            "Proofreading manuscript verified successfully against the stored file metadata and checksum.",
        },
      });

      const linked = await tx.productionRecord.updateMany({
        where: {
          id: production.id,
          manuscriptId: file.manuscriptId,
          status: "PROOFREADING",
          typesetFileId: production.typesetFileId,
        },
        data: {
          proofreadFileId: file.id,
          proofreadingCompletedAt: new Date(),
        },
      });

      if (linked.count !== 1) {
        throw new ConflictException(
          "The proofreading manuscript cannot be finalized because the manuscript is no longer in the proofreading stage.",
        );
      }

      return finalized;
    });

    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "production.proofread_upload_finalized",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId: file.manuscriptId,
      versionId: file.versionId,
      newValues: {
        productionRecordId: production.id,
        sourceTypesetFileId: production.typesetFileId,
        category: "PROOFREAD_MANUSCRIPT",
        processingStatus: "UPLOADED",
      },
    });

    return serializeFile(updated);
  }
  @Post("production/:id/finalize-proof-upload")
  @Permissions(PERMISSIONS.productionManage)
  async finalizeProofUpload(
    @Param("id") id: string,
    @Body() dto: FinalizeProductionUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    const file = await this.prisma.manuscriptFile.findFirst({
      where: {
        id,
        active: true,
        uploadedById: user.sub,
        category: "PROOF",
      },
    });

    if (!file) {
      throw new NotFoundException(
        "The proof file could not be found or is no longer available.",
      );
    }

    const production = await this.assertProductionCanUploadProof(
      file.manuscriptId,
      user,
    );

    const productionRecordId =
      file.metadata &&
      typeof file.metadata === "object" &&
      !Array.isArray(file.metadata) &&
      "productionRecordId" in file.metadata
        ? String(file.metadata.productionRecordId)
        : "";

    if (productionRecordId !== production.id) {
      throw new NotFoundException(
        "The proof file could not be found or is no longer available.",
      );
    }

    if (file.versionId !== production.versionId) {
      throw new ConflictException(
        "The proof does not belong to the accepted version currently in production.",
      );
    }

    if (file.processingStatus !== "PENDING_UPLOAD") {
      throw new ConflictException(
        "This proof upload has already been finalized.",
      );
    }

    let object: HeadObjectCommandOutput;

    try {
      object = await this.storage.headObject(file.storagePath);
    } catch {
      throw new BadRequestException(
        "The uploaded proof could not be verified in storage. Please upload the file again.",
      );
    }

    if (
      object.ContentLength !== undefined &&
      BigInt(object.ContentLength) !== file.sizeBytes
    ) {
      throw new BadRequestException(
        "The uploaded proof file size does not match the expected file size.",
      );
    }

    if (object.ContentType && object.ContentType !== file.mimeType) {
      throw new BadRequestException(
        "The uploaded proof file type does not match the file type specified during upload.",
      );
    }

    if (
      dto.checksum.toLowerCase() !== file.checksum.toLowerCase() ||
      object.Metadata?.sha256?.toLowerCase() !== file.checksum.toLowerCase()
    ) {
      throw new BadRequestException(
        "The uploaded proof failed integrity verification. Please upload the file again.",
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const finalized = await tx.manuscriptFile.update({
        where: {
          id: file.id,
        },
        data: {
          checksum: file.checksum.toLowerCase(),
          processingStatus: "UPLOADED",
          metadataSanitizationNote:
            "Production proof verified successfully against the stored file metadata and checksum.",
        },
      });

      const linked = await tx.productionRecord.updateMany({
        where: {
          id: production.id,
          manuscriptId: file.manuscriptId,
          status: production.productionStatus,
          typesetFileId: production.typesetFileId,
        },
        data: {
          proofFileId: file.id,
          proofCorrectionsFileId:
            production.productionStatus === "CORRECTIONS_RECEIVED"
              ? file.id
              : undefined,
          status: "PROOFS",
          proofsSentAt: null,
          authorProofStatus: "NOT_SENT",
          authorProofRespondedAt: null,
          authorProofApprovedAt: null,
          authorCorrectionNotes: null,
          authorAnnotatedProofFileId: null,
        },
      });

      if (linked.count !== 1) {
        throw new ConflictException(
          "The proof cannot be finalized because the manuscript is no longer in the proof preparation stage.",
        );
      }

      return finalized;
    });

    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "production.proof_upload_finalized",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId: file.manuscriptId,
      versionId: file.versionId,
      newValues: {
        productionRecordId: production.id,
        category: "PROOF",
        processingStatus: "UPLOADED",
      },
    });

    return serializeFile(updated);
  }

  @Post("production/:id/finalize-author-annotated-proof-upload")
  @Permissions(PERMISSIONS.manuscriptsSubmit)
  async finalizeAuthorAnnotatedProofUpload(
    @Param("id") id: string,
    @Body() dto: FinalizeProductionUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    const file = await this.prisma.manuscriptFile.findFirst({
      where: {
        id,
        active: true,
        uploadedById: user.sub,
        category: "AUTHOR_ANNOTATED_PROOF",
      },
    });

    if (!file) {
      throw new NotFoundException(
        "The annotated proof file could not be found or is no longer available.",
      );
    }

    const production = await this.assertAuthorCanUploadAnnotatedProof(
      file.manuscriptId,
      user,
    );

    const productionRecordId =
      file.metadata &&
      typeof file.metadata === "object" &&
      !Array.isArray(file.metadata) &&
      "productionRecordId" in file.metadata
        ? String(file.metadata.productionRecordId)
        : "";

    if (productionRecordId !== production.id) {
      throw new NotFoundException(
        "The annotated proof file could not be found or is no longer available.",
      );
    }

    if (file.versionId !== production.versionId) {
      throw new ConflictException(
        "The annotated proof does not belong to the manuscript version currently under author review.",
      );
    }

    if (file.processingStatus !== "PENDING_UPLOAD") {
      throw new ConflictException(
        "This annotated proof upload has already been finalized.",
      );
    }

    let object: HeadObjectCommandOutput;

    try {
      object = await this.storage.headObject(file.storagePath);
    } catch {
      throw new BadRequestException(
        "The uploaded annotated proof could not be verified in storage. Please upload the file again.",
      );
    }

    if (
      object.ContentLength !== undefined &&
      BigInt(object.ContentLength) !== file.sizeBytes
    ) {
      throw new BadRequestException(
        "The uploaded annotated proof file size does not match the expected file size.",
      );
    }

    if (object.ContentType && object.ContentType !== file.mimeType) {
      throw new BadRequestException(
        "The uploaded annotated proof file type does not match the file type specified during upload.",
      );
    }

    if (
      dto.checksum.toLowerCase() !== file.checksum.toLowerCase() ||
      object.Metadata?.sha256?.toLowerCase() !== file.checksum.toLowerCase()
    ) {
      throw new BadRequestException(
        "The uploaded annotated proof failed integrity verification. Please upload the file again.",
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const previousAnnotatedProofFileId =
        production.authorAnnotatedProofFileId;

      const finalized = await tx.manuscriptFile.update({
        where: {
          id: file.id,
        },
        data: {
          checksum: file.checksum.toLowerCase(),
          processingStatus: "UPLOADED",
          metadataSanitizationNote:
            "Author-annotated proof verified successfully against the stored file metadata and checksum.",
        },
      });

      const linked = await tx.productionRecord.updateMany({
        where: {
          id: production.id,
          manuscriptId: file.manuscriptId,
          status: "PROOFS",
          authorProofStatus: "AWAITING_AUTHOR",
          proofsSentAt: {
            not: null,
          },
        },
        data: {
          authorAnnotatedProofFileId: file.id,
        },
      });

      if (linked.count !== 1) {
        throw new ConflictException(
          "The annotated proof cannot be finalized because author proof review is no longer awaiting a response.",
        );
      }

      if (
        previousAnnotatedProofFileId &&
        previousAnnotatedProofFileId !== file.id
      ) {
        await tx.manuscriptFile.updateMany({
          where: {
            id: previousAnnotatedProofFileId,
            manuscriptId: file.manuscriptId,
            category: "AUTHOR_ANNOTATED_PROOF",
            active: true,
          },
          data: {
            active: false,
          },
        });
      }

      return finalized;
    });

    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "production.author_annotated_proof_upload_finalized",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId: file.manuscriptId,
      versionId: file.versionId,
      newValues: {
        productionRecordId: production.id,
        sourceProofFileId: production.proofFileId,
        category: "AUTHOR_ANNOTATED_PROOF",
        processingStatus: "UPLOADED",
      },
    });

    return serializeFile(updated);
  }
  @Post("production/:id/finalize-copyedited-upload")
  @Permissions(PERMISSIONS.productionManage)
  async finalizeCopyeditedUpload(
    @Param("id") id: string,
    @Body() dto: FinalizeProductionUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    const file = await this.prisma.manuscriptFile.findFirst({
      where: {
        id,
        active: true,
        uploadedById: user.sub,
        category: "COPYEDITED_MANUSCRIPT",
      },
    });

    if (!file) {
      throw new NotFoundException("Copyedited manuscript file not found");
    }

    const production = await this.assertProductionCanUploadCopyedited(
      file.manuscriptId,
      user,
    );

    const productionRecordId =
      file.metadata &&
      typeof file.metadata === "object" &&
      !Array.isArray(file.metadata) &&
      "productionRecordId" in file.metadata
        ? String(file.metadata.productionRecordId)
        : "";

    if (productionRecordId !== production.id) {
      throw new NotFoundException("Copyedited manuscript file not found");
    }

    if (file.versionId !== production.versionId) {
      throw new ConflictException(
        "Copyedited manuscript file does not belong to the active accepted version",
      );
    }

    if (file.processingStatus !== "PENDING_UPLOAD") {
      throw new ConflictException(
        "Copyedited manuscript upload has already been finalized",
      );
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
        where: {
          id: file.id,
        },
        data: {
          checksum: file.checksum.toLowerCase(),
          processingStatus: "UPLOADED",
          metadataSanitizationNote:
            "Production copyedited manuscript verified against storage metadata and checksum.",
        },
      });

      const linked = await tx.productionRecord.updateMany({
        where: {
          id: production.id,
          manuscriptId: file.manuscriptId,
          status: "COPYEDITING",
        },
        data: {
          copyeditedFileId: file.id,
          copyeditingCompletedAt: new Date(),
          status: "TYPESETTING",
        },
      });

      if (linked.count !== 1) {
        throw new ConflictException(
          "Production is no longer in the copyediting stage",
        );
      }

      return finalized;
    });

    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "production.copyedited_upload_finalized",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId: file.manuscriptId,
      versionId: file.versionId,
      newValues: {
        productionRecordId: production.id,
        category: "COPYEDITED_MANUSCRIPT",
        processingStatus: "UPLOADED",
      },
    });

    return serializeFile(updated);
  }

  @Post("production/:id/finalize-typeset-upload")
  @Permissions(PERMISSIONS.productionManage)
  async finalizeTypesetUpload(
    @Param("id") id: string,
    @Body() dto: FinalizeProductionUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    const file = await this.prisma.manuscriptFile.findFirst({
      where: {
        id,
        active: true,
        uploadedById: user.sub,
        category: "TYPESET_MANUSCRIPT",
      },
    });

    if (!file) {
      throw new NotFoundException(
        "The typeset manuscript file could not be found or is no longer available.",
      );
    }

    const production = await this.assertProductionCanUploadTypeset(
      file.manuscriptId,
      user,
    );

    const productionRecordId =
      file.metadata &&
      typeof file.metadata === "object" &&
      !Array.isArray(file.metadata) &&
      "productionRecordId" in file.metadata
        ? String(file.metadata.productionRecordId)
        : "";

    if (productionRecordId !== production.id) {
      throw new NotFoundException(
        "The typeset manuscript file could not be found or is no longer available.",
      );
    }

    if (file.versionId !== production.versionId) {
      throw new ConflictException(
        "The typeset manuscript does not belong to the accepted version currently in production.",
      );
    }

    if (file.processingStatus !== "PENDING_UPLOAD") {
      throw new ConflictException(
        "This typeset manuscript upload has already been finalized.",
      );
    }

    let object: HeadObjectCommandOutput;

    try {
      object = await this.storage.headObject(file.storagePath);
    } catch {
      throw new BadRequestException(
        "The uploaded typeset manuscript could not be verified in storage. Please upload the file again.",
      );
    }

    if (
      object.ContentLength !== undefined &&
      BigInt(object.ContentLength) !== file.sizeBytes
    ) {
      throw new BadRequestException(
        "The uploaded typeset manuscript file size does not match the expected file size.",
      );
    }

    if (object.ContentType && object.ContentType !== file.mimeType) {
      throw new BadRequestException(
        "The uploaded typeset manuscript file type does not match the file type specified during upload.",
      );
    }

    if (
      dto.checksum.toLowerCase() !== file.checksum.toLowerCase() ||
      object.Metadata?.sha256?.toLowerCase() !== file.checksum.toLowerCase()
    ) {
      throw new BadRequestException(
        "The uploaded typeset manuscript failed integrity verification. Please upload the file again.",
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const finalized = await tx.manuscriptFile.update({
        where: {
          id: file.id,
        },
        data: {
          checksum: file.checksum.toLowerCase(),
          processingStatus: "UPLOADED",
          metadataSanitizationNote:
            "Production typeset manuscript verified successfully against the stored file metadata and checksum.",
        },
      });

      const linked = await tx.productionRecord.updateMany({
        where: {
          id: production.id,
          manuscriptId: file.manuscriptId,
          status: "TYPESETTING",
          copyeditedFileId: production.copyeditedFileId,
        },
        data: {
          typesetFileId: file.id,
          typesettingCompletedAt: new Date(),
          proofreadingStartedAt: null,
          proofreadingCompletedAt: null,
          proofreadFileId: null,
          status: "PROOFREADING",
        },
      });

      if (linked.count !== 1) {
        throw new ConflictException(
          "The typeset manuscript cannot be finalized because the manuscript is no longer in the technical formatting stage.",
        );
      }

      return finalized;
    });

    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "production.typeset_upload_finalized",
      entityType: "ManuscriptFile",
      entityId: file.id,
      manuscriptId: file.manuscriptId,
      versionId: file.versionId,
      newValues: {
        productionRecordId: production.id,
        sourceCopyeditedFileId: production.copyeditedFileId,
        category: "TYPESET_MANUSCRIPT",
        processingStatus: "UPLOADED",
      },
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
          ...(this.hasProductionFileAccess(user)
            ? {
                OR: [
                  {
                    visibility: {
                      in: this.allowedVisibilities(user),
                    },
                  },
                  {
                    productionAcceptedSource: {
                      some: { manuscriptId },
                    },
                  },
                ],
              }
            : {
                visibility: {
                  in: this.allowedVisibilities(user),
                },
              }),
          ...(!this.hasProductionFileAccess(user) && effectiveVersionId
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
        deletedAt: null,
        ...(this.hasProductionFileAccess(user)
          ? {
              OR: [
                {
                  visibility: {
                    in: this.allowedVisibilities(user),
                  },
                },
                {
                  productionAcceptedSource: {
                    some: {},
                  },
                },
              ],
            }
          : user.activeRoleKey === ROLE_KEYS.registeredUser ||
              user.activeRoleKey === ROLE_KEYS.author
            ? {
                OR: [
                  {
                    visibility: {
                      in: this.allowedVisibilities(user),
                    },
                  },
                  {
                    productionProof: {
                      some: {
                        proofsSentAt: {
                          not: null,
                        },
                      },
                    },
                  },
                  {
                    category: "AUTHOR_ANNOTATED_PROOF",
                    uploadedById: user.sub,
                    productionAuthorAnnotatedProof: {
                      some: {},
                    },
                  },
                ],
              }
            : {
                visibility: {
                  in: this.allowedVisibilities(user),
                },
              }),
      },
    });
    if (!file) throw new NotFoundException("File not found");
    if (
      user.activeRoleKey === ROLE_KEYS.reviewer &&
      (!reviewerCategories.includes(file.category as never) ||
        file.processingStatus !== "APPROVED" ||
        !file.reviewerApprovedAt)
    ) {
      throw new NotFoundException("File not found");
    }
    let accessVersionId = file.versionId ?? undefined;
    if (user.activeRoleKey === ROLE_KEYS.reviewer) {
      // Use the assigned review version, which may explicitly inherit this file
      // from a previous upload version. Do not grant access to arbitrary history.
      const assignment = await this.prisma.reviewerAssignment.findFirst({
        where: {
          manuscriptId: file.manuscriptId,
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
      if (!assignment) throw new NotFoundException("File not found");
      if (file.versionId !== assignment.versionId) {
        const inherited = await this.prisma.manuscriptVersionFile.findFirst({
          where: {
            manuscriptVersionId: assignment.versionId,
            manuscriptFileId: file.id,
          },
          select: { id: true },
        });
        if (!inherited) throw new NotFoundException("File not found");
      }
      accessVersionId = assignment.versionId;
    }
    await this.assertManuscriptAccess(file.manuscriptId, user, accessVersionId);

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

  private async assertAuthorCanUploadAnnotatedProof(
    manuscriptId: string,
    user: RequestUser,
  ) {
    const production = await this.prisma.productionRecord.findFirst({
      where: {
        manuscriptId,
        status: "PROOFS",
        authorProofStatus: "AWAITING_AUTHOR",
        proofsSentAt: {
          not: null,
        },
        manuscript: {
          deletedAt: null,
          status: "PROOFS_SENT",
          createdById: user.sub,
        },
      },
      select: {
        id: true,
        manuscriptId: true,
        proofFileId: true,
        authorAnnotatedProofFileId: true,
        manuscript: {
          select: {
            currentVersionId: true,
          },
        },
        proofFile: {
          select: {
            id: true,
            active: true,
            deletedAt: true,
            processingStatus: true,
            category: true,
          },
        },
      },
    });

    if (
      !production ||
      !production.manuscript.currentVersionId ||
      !production.proofFileId ||
      !production.proofFile ||
      !production.proofFile.active ||
      production.proofFile.deletedAt ||
      production.proofFile.processingStatus !== "UPLOADED" ||
      production.proofFile.category !== "PROOF"
    ) {
      throw new NotFoundException(
        "The manuscript proof is not currently available for an annotated author response.",
      );
    }

    return {
      id: production.id,
      manuscriptId: production.manuscriptId,
      versionId: production.manuscript.currentVersionId,
      proofFileId: production.proofFileId,
      authorAnnotatedProofFileId: production.authorAnnotatedProofFileId,
    };
  }
  private async assertProductionCanUploadProofread(
    manuscriptId: string,
    user: RequestUser,
  ) {
    if (user.activeRoleKey !== ROLE_KEYS.productionEditor) {
      throw new NotFoundException(
        "The manuscript is not available in your Production workspace.",
      );
    }

    const production = await this.prisma.productionRecord.findFirst({
      where: {
        manuscriptId,
        status: "PROOFREADING",
        manuscript: {
          deletedAt: null,
          status: "IN_COPYEDITING",
          journalId: user.journalIds.length
            ? { in: user.journalIds }
            : undefined,
        },
      },
      select: {
        id: true,
        manuscriptId: true,
        status: true,
        typesetFileId: true,
        manuscript: {
          select: {
            currentVersionId: true,
          },
        },
        typesetFile: {
          select: {
            id: true,
            active: true,
            deletedAt: true,
            processingStatus: true,
            category: true,
          },
        },
      },
    });

    if (
      !production ||
      !production.manuscript.currentVersionId ||
      !production.typesetFileId ||
      !production.typesetFile ||
      !production.typesetFile.active ||
      production.typesetFile.deletedAt ||
      production.typesetFile.processingStatus !== "UPLOADED" ||
      production.typesetFile.category !== "TYPESET_MANUSCRIPT"
    ) {
      throw new ConflictException(
        "A finalized typeset manuscript is required before proofreading can begin.",
      );
    }

    return {
      id: production.id,
      manuscriptId: production.manuscriptId,
      versionId: production.manuscript.currentVersionId,
      typesetFileId: production.typesetFileId,
    };
  }
  private async assertProductionCanUploadProof(
    manuscriptId: string,
    user: RequestUser,
  ) {
    if (user.activeRoleKey !== ROLE_KEYS.productionEditor) {
      throw new NotFoundException(
        "The manuscript is not available in your Production workspace.",
      );
    }

    const journalScope = user.journalIds.length
      ? { in: user.journalIds }
      : undefined;

    const production = await this.prisma.productionRecord.findFirst({
      where: {
        manuscriptId,
        OR: [
          {
            status: "PROOFREADING",
            manuscript: {
              deletedAt: null,
              status: "IN_COPYEDITING",
              journalId: journalScope,
            },
          },
          {
            status: "CORRECTIONS_RECEIVED",
            manuscript: {
              deletedAt: null,
              status: "PROOF_CORRECTIONS_RECEIVED",
              journalId: journalScope,
            },
          },
        ],
      },
      select: {
        id: true,
        manuscriptId: true,
        status: true,
        typesetFileId: true,
        proofreadFileId: true,
        proofreadingCompletedAt: true,
        manuscript: {
          select: {
            currentVersionId: true,
          },
        },
        typesetFile: {
          select: {
            id: true,
            active: true,
            deletedAt: true,
            processingStatus: true,
            category: true,
          },
        },
        proofreadFile: {
          select: {
            id: true,
            active: true,
            deletedAt: true,
            processingStatus: true,
            category: true,
          },
        },
      },
    });

    if (
      !production ||
      !production.manuscript.currentVersionId ||
      !production.typesetFileId ||
      !production.typesetFile ||
      !production.typesetFile.active ||
      production.typesetFile.deletedAt ||
      production.typesetFile.processingStatus !== "UPLOADED" ||
      production.typesetFile.category !== "TYPESET_MANUSCRIPT"
    ) {
      throw new ConflictException(
        "A finalized typeset manuscript is required before a proof can be prepared.",
      );
    }

    if (
      production.status === "PROOFREADING" &&
      (!production.proofreadFileId ||
        !production.proofreadFile ||
        !production.proofreadFile.active ||
        production.proofreadFile.deletedAt ||
        production.proofreadFile.processingStatus !== "UPLOADED" ||
        production.proofreadFile.category !== "PROOFREAD_MANUSCRIPT" ||
        !production.proofreadingCompletedAt)
    ) {
      throw new ConflictException(
        "Proofreading must be completed before the PDF proof can be prepared for Author Review.",
      );
    }

    return {
      id: production.id,
      manuscriptId: production.manuscriptId,
      versionId: production.manuscript.currentVersionId,
      typesetFileId: production.typesetFileId,
      proofreadFileId: production.proofreadFileId,
      productionStatus: production.status,
    };
  }
  private async assertProductionCanUploadTypeset(
    manuscriptId: string,
    user: RequestUser,
  ) {
    if (user.activeRoleKey !== ROLE_KEYS.productionEditor) {
      throw new NotFoundException(
        "The manuscript is not available in your Production workspace.",
      );
    }

    const production = await this.prisma.productionRecord.findFirst({
      where: {
        manuscriptId,
        status: "TYPESETTING",
        manuscript: {
          deletedAt: null,
          status: "IN_COPYEDITING",
          journalId: user.journalIds.length
            ? { in: user.journalIds }
            : undefined,
        },
      },
      select: {
        id: true,
        manuscriptId: true,
        copyeditedFileId: true,
        manuscript: {
          select: {
            currentVersionId: true,
          },
        },
        copyeditedFile: {
          select: {
            id: true,
            active: true,
            deletedAt: true,
            processingStatus: true,
            category: true,
          },
        },
      },
    });

    if (
      !production ||
      !production.manuscript.currentVersionId ||
      !production.copyeditedFileId ||
      !production.copyeditedFile ||
      !production.copyeditedFile.active ||
      production.copyeditedFile.deletedAt ||
      production.copyeditedFile.processingStatus !== "UPLOADED" ||
      production.copyeditedFile.category !== "COPYEDITED_MANUSCRIPT"
    ) {
      throw new ConflictException(
        "A finalized copyedited manuscript is required before technical formatting can begin.",
      );
    }

    return {
      id: production.id,
      manuscriptId: production.manuscriptId,
      versionId: production.manuscript.currentVersionId,
      copyeditedFileId: production.copyeditedFileId,
    };
  }

  private async assertProductionCanUploadCopyedited(
    manuscriptId: string,
    user: RequestUser,
  ) {
    if (user.activeRoleKey !== ROLE_KEYS.productionEditor) {
      throw new NotFoundException("Production manuscript not found");
    }

    const production = await this.prisma.productionRecord.findFirst({
      where: {
        manuscriptId,
        status: "COPYEDITING",
        manuscript: {
          deletedAt: null,
          status: "IN_COPYEDITING",
          journalId: user.journalIds.length
            ? { in: user.journalIds }
            : undefined,
        },
      },
      select: {
        id: true,
        manuscriptId: true,
        manuscript: {
          select: {
            currentVersionId: true,
          },
        },
      },
    });

    if (!production || !production.manuscript.currentVersionId) {
      throw new NotFoundException("Production manuscript not found");
    }

    return {
      id: production.id,
      manuscriptId: production.manuscriptId,
      versionId: production.manuscript.currentVersionId,
    };
  }

  private hasProductionFileAccess(user: RequestUser) {
    return (
      user.activeRoleKey === ROLE_KEYS.productionEditor ||
      user.permissions.includes(PERMISSIONS.productionView)
    );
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
    if (
      user.activeRoleKey !== ROLE_KEYS.registeredUser &&
      user.activeRoleKey !== ROLE_KEYS.author
    ) {
      throw new NotFoundException("Manuscript not found");
    }

    const manuscript = await this.prisma.manuscript.findFirst({
      where: {
        id: manuscriptId,
        currentVersionId: versionId,
        deletedAt: null,
        createdById: user.sub,
      },
      select: {
        id: true,
        status: true,
        currentVersionId: true,
        currentVersion: {
          select: {
            id: true,
            status: true,
          },
        },
        revisionRequests: {
          where: {
            status: "Requested",
          },
          orderBy: {
            revisionRequestedAt: "desc",
          },
          take: 1,
          select: {
            id: true,
            versionId: true,
          },
        },
      },
    });

    if (!manuscript) {
      throw new NotFoundException("Manuscript not found");
    }

    const normalDraft =
      manuscript.status === "DRAFT" ||
      manuscript.status === "RETURNED_FOR_TECHNICAL_CORRECTIONS";

    const activeRevisionRequest = manuscript.revisionRequests[0];

    const revisionDraft =
      ["MINOR_REVISION_REQUESTED", "MAJOR_REVISION_REQUESTED"].includes(
        manuscript.status,
      ) &&
      manuscript.currentVersion?.status === "DRAFT" &&
      manuscript.currentVersionId === versionId &&
      activeRevisionRequest !== undefined &&
      activeRevisionRequest.versionId !== versionId;

    if (!normalDraft && !revisionDraft) {
      throw new NotFoundException("Manuscript not found");
    }

    return {
      id: manuscript.id,
      revisionDraft,
    };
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
      endpoint: process.env.S3_PUBLIC_ENDPOINT ?? process.env.S3_ENDPOINT,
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
