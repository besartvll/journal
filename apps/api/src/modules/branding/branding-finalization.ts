import { ConflictException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { PrismaService } from "../../prisma/prisma.service";

export async function claimBrandingAssetForFinalization(
  prisma: PrismaService,
  assetId: string,
  uploadedById: string,
  expectedStoragePath: string,
): Promise<string> {
  const token = randomUUID();
  const leaseUntil = new Date(Date.now() + 15 * 60 * 1000);

  const result = await prisma.brandingAsset.updateMany({
    where: {
      id: assetId,
      journalId: null,
      uploadedById,
      storagePath: expectedStoragePath,
      processingStatus: "PENDING_UPLOAD",
      finalizationToken: null,
    },
    data: {
      processingStatus: "FINALIZING",
      finalizationToken: token,
      finalizationLeaseUntil: leaseUntil,
    },
  });

  if (result.count !== 1) {
    throw new ConflictException(
      "Branding asset is already being finalized or is no longer pending",
    );
  }

  return token;
}

export async function releaseBrandingAssetFinalization(
  prisma: PrismaService,
  assetId: string,
  uploadedById: string,
  expectedStoragePath: string,
  finalizationToken: string,
): Promise<boolean> {
  const result = await prisma.brandingAsset.updateMany({
    where: {
      id: assetId,
      journalId: null,
      uploadedById,
      storagePath: expectedStoragePath,
      processingStatus: "FINALIZING",
      finalizationToken,
    },
    data: {
      processingStatus: "PENDING_UPLOAD",
      finalizationToken: null,
      finalizationLeaseUntil: null,
    },
  });

  return result.count === 1;
}

export type BrandingAssetFinalizationState =
  | "READY_VERIFIED"
  | "STILL_FINALIZING"
  | "OTHER_STATE"
  | "UNKNOWN";

export async function inspectBrandingAssetFinalization(
  prisma: PrismaService,
  assetId: string,
  uploadedById: string,
  originalStoragePath: string,
  verifiedStoragePath: string,
): Promise<BrandingAssetFinalizationState> {
  try {
    const asset = await prisma.brandingAsset.findFirst({
      where: {
        id: assetId,
        journalId: null,
        uploadedById,
      },
      select: {
        processingStatus: true,
        storagePath: true,
      },
    });

    if (!asset) {
      return "UNKNOWN";
    }

    if (
      asset.processingStatus === "READY" &&
      asset.storagePath === verifiedStoragePath
    ) {
      return "READY_VERIFIED";
    }

    if (
      asset.processingStatus === "FINALIZING" &&
      asset.storagePath === originalStoragePath
    ) {
      return "STILL_FINALIZING";
    }

    return "OTHER_STATE";
  } catch {
    return "UNKNOWN";
  }
}


export async function isBrandingFinalizationLeaseExpired(
  prisma: PrismaService,
  assetId: string,
  uploadedById: string,
): Promise<boolean> {
  const now = new Date();

  try {
    const count = await prisma.brandingAsset.count({
      where: {
        id: assetId,
        journalId: null,
        uploadedById,
        processingStatus: "FINALIZING",
        finalizationToken: {
          not: null,
        },
        finalizationLeaseUntil: {
          lt: now,
        },
      },
    });

    return count === 1;
  } catch {
    // Unknown database state must not authorize recovery.
    return false;
  }
}