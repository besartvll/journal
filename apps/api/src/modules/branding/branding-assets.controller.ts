import { Public } from "../../common/public.decorator";
import {
  Header,
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  StreamableFile,
  NotFoundException,
  Param,
  Post,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { PERMISSIONS } from "@jms/shared";
import { createHash, randomUUID } from "node:crypto";

import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { StorageService } from "../../storage/storage.service";

import { assertPlatformBrandingAccess } from "./branding-access";
import {
  FinalizeBrandingAssetUploadDto,
  InitiateBrandingAssetUploadDto,
} from "./branding-assets.dto";
import { verifyBrandingImage } from "./branding-image-validation";
import {
  claimBrandingAssetForFinalization,
  inspectBrandingAssetFinalization,
  releaseBrandingAssetFinalization,
} from "./branding-finalization";

@ApiBearerAuth()
@ApiTags("branding-assets")
@Controller("branding/assets")
export class BrandingAssetsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  @Get("platform/:id/preview")
  @Permissions(PERMISSIONS.settingsManage)
  async getPrivatePlatformAssetImage(
    @Param("id") id: string,
    @CurrentUser() user: RequestUser,
  ) {
    assertPlatformBrandingAccess(user);

    const asset = await this.prisma.brandingAsset.findFirst({
      where: {
        id,
        journalId: null,
        processingStatus: "READY",
      },
    });

    if (!asset) {
      throw new NotFoundException("Branding asset not found");
    }

    return this.readBrandingImage(asset.storagePath, asset.mimeType);
  }

  @Header("Cross-Origin-Resource-Policy", "cross-origin")
  @Public()
  @Get("platform/:id/public")
  async getPublicPlatformAssetImage(@Param("id") id: string) {
    const published = await this.prisma.systemSetting.findUnique({
      where: { key: "branding.published" },
      select: { value: true },
    });

    if (!published?.value || typeof published.value !== "object") {
      throw new NotFoundException("Published branding not found");
    }

    const config = published.value as {
      assets?: Record<string, unknown>;
    };

    const allowedFields = [
      "logoFileId",
      "darkLogoFileId",
      "symbolFileId",
      "faviconFileId",
    ];

    const publishedIds = allowedFields.map((field) => config.assets?.[field]);

    if (!publishedIds.includes(id)) {
      throw new NotFoundException("Published branding asset not found");
    }

    const asset = await this.prisma.brandingAsset.findFirst({
      where: {
        id,
        journalId: null,
        processingStatus: "READY",
      },
    });

    if (!asset) {
      throw new NotFoundException("Published branding asset not found");
    }

    return this.readBrandingImage(asset.storagePath, asset.mimeType);
  }

  private async readBrandingImage(
    storagePath: string,
    mimeType: string,
  ): Promise<StreamableFile> {
    if (!["image/png", "image/webp"].includes(mimeType)) {
      throw new NotFoundException("Unsupported branding image");
    }

    let buffer: Buffer;

    try {
      buffer = await this.storage.getObjectBuffer(storagePath);
    } catch {
      throw new NotFoundException("Branding image unavailable");
    }

    return new StreamableFile(buffer, {
      type: mimeType,
      disposition: "inline",
      length: buffer.length,
    });
  }
  @Post("platform/initiate-upload")
  @Permissions(PERMISSIONS.settingsManage)
  async initiatePlatformUpload(
    @Body() dto: InitiateBrandingAssetUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    assertPlatformBrandingAccess(user);

    const objectId = randomUUID();
    const extension = dto.mimeType === "image/png" ? ".png" : ".webp";
    const storagePath = `branding/platform/${dto.kind.toLowerCase()}/${objectId}${extension}`;
    const checksum = dto.checksum.toLowerCase();

    const s3 = new S3Client({
      region: process.env.S3_REGION,
      endpoint: process.env.S3_PUBLIC_ENDPOINT ?? process.env.S3_ENDPOINT,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY ?? "",
        secretAccessKey: process.env.S3_SECRET_KEY ?? "",
      },
    });

    const headers = {
      "Content-Type": dto.mimeType,
      "x-amz-meta-sha256": checksum,
      "x-amz-checksum-sha256": Buffer.from(checksum, "hex").toString("base64"),
    };

    const uploadUrl = await getSignedUrl(
      s3,
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: storagePath,
        ContentType: dto.mimeType,
        Metadata: { sha256: checksum },
        ChecksumSHA256: headers["x-amz-checksum-sha256"],
      }),
      {
        expiresIn: 900,
        signableHeaders: new Set([
          "content-type",
          "x-amz-checksum-sha256",
          "x-amz-meta-sha256",
        ]),
        unhoistableHeaders: new Set([
          "x-amz-checksum-sha256",
          "x-amz-meta-sha256",
        ]),
      },
    );

    const asset = await this.prisma.brandingAsset.create({
      data: {
        journalId: null,
        kind: dto.kind,
        originalFilename: dto.filename,
        mimeType: dto.mimeType,
        sizeBytes: BigInt(dto.sizeBytes),
        checksum,
        storagePath,
        uploadedById: user.sub,
        processingStatus: "PENDING_UPLOAD",
      },
    });

    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "branding.asset_upload_initiated",
      entityType: "BrandingAsset",
      entityId: asset.id,
      newValues: {
        kind: asset.kind,
        mimeType: asset.mimeType,
        sizeBytes: dto.sizeBytes,
        scope: "platform",
      },
    });

    return {
      asset: {
        id: asset.id,
        kind: asset.kind,
        mimeType: asset.mimeType,
        sizeBytes: Number(asset.sizeBytes),
        processingStatus: asset.processingStatus,
      },
      uploadUrl,
      headers,
      expiresIn: 900,
    };
  }

  @Post("platform/:id/finalize-upload")
  @Permissions(PERMISSIONS.settingsManage)
  async finalizePlatformUpload(
    @Param("id") id: string,
    @Body() dto: FinalizeBrandingAssetUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    assertPlatformBrandingAccess(user);

    const asset = await this.prisma.brandingAsset.findFirst({
      where: {
        id,
        journalId: null,
        uploadedById: user.sub,
      },
    });

    if (!asset) {
      throw new NotFoundException("Branding asset not found");
    }

    if (asset.processingStatus !== "PENDING_UPLOAD") {
      throw new ConflictException("Branding asset upload is not pending");
    }

    if (dto.checksum.toLowerCase() !== asset.checksum.toLowerCase()) {
      throw new BadRequestException("Branding asset checksum mismatch");
    }

    let object;
    try {
      object = await this.storage.headObject(asset.storagePath);
    } catch {
      throw new BadRequestException(
        "Uploaded branding asset not found in storage",
      );
    }

    if (
      object.ContentLength === undefined ||
      BigInt(object.ContentLength) !== asset.sizeBytes ||
      object.ContentType !== asset.mimeType ||
      object.Metadata?.sha256?.toLowerCase() !== asset.checksum.toLowerCase()
    ) {
      throw new BadRequestException(
        "Uploaded branding asset metadata mismatch",
      );
    }

    let buffer: Buffer;
    try {
      buffer = await this.storage.getObjectBuffer(asset.storagePath);
    } catch {
      throw new BadRequestException("Unable to read uploaded branding asset");
    }

    if (BigInt(buffer.length) !== asset.sizeBytes) {
      throw new BadRequestException("Uploaded branding asset size mismatch");
    }

    await verifyBrandingImage(buffer, asset.mimeType, asset.checksum);

    const finalizationToken = await claimBrandingAssetForFinalization(
      this.prisma,
      asset.id,
      user.sub,
      asset.storagePath,
    );

    // The verified object must not be writable through the upload URL.
    const extension = asset.mimeType === "image/png" ? ".png" : ".webp";
    const verifiedPath = `branding/verified/platform/${asset.id}/${randomUUID()}${extension}`;

    try {
      await this.storage.putObjectBuffer(verifiedPath, buffer, asset.mimeType, {
        sha256: asset.checksum.toLowerCase(),
      });
    } catch {
      try {
        await releaseBrandingAssetFinalization(
          this.prisma,
          asset.id,
          user.sub,
          asset.storagePath,
          finalizationToken,
        );
      } catch {
        // Preserve FINALIZING if the database cannot confirm the release.
      }

      throw new BadRequestException("Unable to store verified branding asset");
    }

    let result: { count: number };

    try {
      result = await this.prisma.brandingAsset.updateMany({
        where: {
          id: asset.id,
          journalId: null,
          uploadedById: user.sub,
          processingStatus: "FINALIZING",
          storagePath: asset.storagePath,
          finalizationToken,
          finalizationLeaseUntil: {
            gt: new Date(),
          },
        },
        data: {
          storagePath: verifiedPath,
          processingStatus: "READY",
          finalizationToken: null,
          finalizationLeaseUntil: null,
        },
      });
    } catch (error) {
      // The update may have committed before Prisma reported an error.
      // Inspection is diagnostic only; never delete or release here.
      const state = await inspectBrandingAssetFinalization(
        this.prisma,
        asset.id,
        user.sub,
        asset.storagePath,
        verifiedPath,
      );

      if (state === "READY_VERIFIED") {
        // Database references verifiedPath: preserve the object.
      }

      // For all states, preserve the object and original error.
      // Reconciliation must be handled by a separate safe workflow.
      throw error;
    }

    if (result.count !== 1) {
      // Preserve the verified object until reconciliation.
      // A state inspection is diagnostic, not permission to delete.
      await inspectBrandingAssetFinalization(
        this.prisma,
        asset.id,
        user.sub,
        asset.storagePath,
        verifiedPath,
      );

      throw new ConflictException(
        "Branding asset finalization state has changed",
      );
    }

    await this.audit.log({
      userId: user.sub,
      sessionId: user.sessionId,
      activeRoleKey: user.activeRoleKey,
      action: "branding.asset_upload_finalized",
      entityType: "BrandingAsset",
      entityId: asset.id,
      newValues: {
        kind: asset.kind,
        mimeType: asset.mimeType,
        sizeBytes: Number(asset.sizeBytes),
        processingStatus: "READY",
        scope: "platform",
      },
    });

    return {
      id: asset.id,
      kind: asset.kind,
      mimeType: asset.mimeType,
      sizeBytes: Number(asset.sizeBytes),
      processingStatus: "READY",
    };
  }
}
