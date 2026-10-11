import { ConflictException } from "@nestjs/common";
import { claimBrandingAssetForFinalization, releaseBrandingAssetFinalization, inspectBrandingAssetFinalization, isBrandingFinalizationLeaseExpired } from "./branding-finalization";

describe("claimBrandingAssetForFinalization", () => {
  function setup(count: number) {
    const prisma = {
      brandingAsset: {
        updateMany: jest.fn().mockResolvedValue({ count }),
      },
    };

    return { prisma };
  }

  const assetId = "asset-1";
  const uploadedById = "test-user";
  const storagePath = "branding/platform/logo/test.png";

  it("claims a pending asset with a unique token and 15-minute lease", async () => {
    const { prisma } = setup(1);
    const before = Date.now();

    const token = await claimBrandingAssetForFinalization(
      prisma as never,
      assetId,
      uploadedById,
      storagePath,
    );

    const after = Date.now();

    expect(token).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    expect(prisma.brandingAsset.updateMany).toHaveBeenCalledTimes(1);

    expect(prisma.brandingAsset.updateMany).toHaveBeenCalledWith({
      where: {
        id: assetId,
        journalId: null,
        uploadedById,
        storagePath,
        processingStatus: "PENDING_UPLOAD",
        finalizationToken: null,
      },
      data: {
        processingStatus: "FINALIZING",
        finalizationToken: token,
        finalizationLeaseUntil: expect.any(Date),
      },
    });

    const call = prisma.brandingAsset.updateMany.mock.calls[0][0];
    const leaseUntil = call.data.finalizationLeaseUntil as Date;

    expect(leaseUntil.getTime()).toBeGreaterThanOrEqual(
      before + 15 * 60 * 1000,
    );
    expect(leaseUntil.getTime()).toBeLessThanOrEqual(
      after + 15 * 60 * 1000,
    );
  });
  it("rejects a claim when the asset is no longer pending", async () => {
    const { prisma } = setup(0);

    await expect(
      claimBrandingAssetForFinalization(
        prisma as never,
        assetId,
        uploadedById,
        storagePath,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it("does not retry a failed claim", async () => {
    const { prisma } = setup(0);

    await expect(
      claimBrandingAssetForFinalization(
        prisma as never,
        assetId,
        uploadedById,
        storagePath,
      ),
    ).rejects.toThrow(ConflictException);

    expect(prisma.brandingAsset.updateMany).toHaveBeenCalledTimes(1);
  });
});


describe("releaseBrandingAssetFinalization", () => {
  const makePrisma = (count: number) => ({
    brandingAsset: {
      updateMany: jest.fn().mockResolvedValue({ count }),
    },
  });

  it("releases a finalizing asset only with its ownership token", async () => {
    const prisma = makePrisma(1);
    const token = "550e8400-e29b-41d4-a716-446655440000";

    const released = await releaseBrandingAssetFinalization(
      prisma as never,
      "asset-1",
      "user-1",
      "branding/platform/logo/test.png",
      token,
    );

    expect(released).toBe(true);
    expect(prisma.brandingAsset.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.brandingAsset.updateMany).toHaveBeenCalledWith({
      where: {
        id: "asset-1",
        journalId: null,
        uploadedById: "user-1",
        storagePath: "branding/platform/logo/test.png",
        processingStatus: "FINALIZING",
        finalizationToken: token,
      },
      data: {
        processingStatus: "PENDING_UPLOAD",
        finalizationToken: null,
        finalizationLeaseUntil: null,
      },
    });
  });
  it("does not release an asset when the conditions do not match", async () => {
    const prisma = makePrisma(0);

    const released = await releaseBrandingAssetFinalization(
      prisma as any,
      "asset-1",
      "user-1",
      "branding/platform/logo/test.png",
      "550e8400-e29b-41d4-a716-446655440000",
    );

    expect(released).toBe(false);
  });

  it("does not release an asset that is already READY", async () => {
    const prisma = makePrisma(0);

    const released = await releaseBrandingAssetFinalization(
      prisma as any,
      "asset-1",
      "user-1",
      "branding/platform/logo/test.png",
      "550e8400-e29b-41d4-a716-446655440000",
    );

    expect(released).toBe(false);
    expect(prisma.brandingAsset.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          processingStatus: "FINALIZING",
        }),
      }),
    );
  });
});


describe("inspectBrandingAssetFinalization", () => {
  const originalPath = "branding/platform/logo/test.png";
  const verifiedPath = "branding/verified/platform/asset-1/verified.png";

  const setup = (asset: unknown) => ({
    brandingAsset: {
      findFirst: jest.fn().mockResolvedValue(asset),
      updateMany: jest.fn(),
    },
  });

  async function inspect(prisma: ReturnType<typeof setup>) {
    return inspectBrandingAssetFinalization(
      prisma as any,
      "asset-1",
      "user-1",
      originalPath,
      verifiedPath,
    );
  }

  it("identifies READY asset referencing the verified object", async () => {
    const prisma = setup({
      processingStatus: "READY",
      storagePath: verifiedPath,
    });

    expect(await inspect(prisma)).toBe("READY_VERIFIED");
    expect(prisma.brandingAsset.updateMany).not.toHaveBeenCalled();
  });

  it("identifies an asset still in FINALIZING", async () => {
    const prisma = setup({
      processingStatus: "FINALIZING",
      storagePath: originalPath,
    });

    expect(await inspect(prisma)).toBe("STILL_FINALIZING");
    expect(prisma.brandingAsset.updateMany).not.toHaveBeenCalled();
  });

  it("identifies a different status or storage path", async () => {
    const prisma = setup({
      processingStatus: "PENDING_UPLOAD",
      storagePath: originalPath,
    });

    expect(await inspect(prisma)).toBe("OTHER_STATE");
    expect(prisma.brandingAsset.updateMany).not.toHaveBeenCalled();
  });

  it("returns UNKNOWN when the asset cannot be found", async () => {
    const prisma = setup(null);

    expect(await inspect(prisma)).toBe("UNKNOWN");
    expect(prisma.brandingAsset.updateMany).not.toHaveBeenCalled();
  });

  it("returns UNKNOWN when the database query fails", async () => {
    const prisma = setup(null);

    prisma.brandingAsset.findFirst.mockRejectedValue(
      new Error("Database unavailable"),
    );

    expect(await inspect(prisma)).toBe("UNKNOWN");
    expect(prisma.brandingAsset.updateMany).not.toHaveBeenCalled();
  });
});

describe("isBrandingFinalizationLeaseExpired", () => {
  function setup(count: number) {
    return {
      brandingAsset: {
        count: jest.fn().mockResolvedValue(count),
        updateMany: jest.fn(),
      },
    };
  }

  const assetId = "asset-1";
  const uploadedById = "user-1";

  it("identifies an expired finalization lease", async () => {
    const prisma = setup(1);
    const before = new Date();

    const expired = await isBrandingFinalizationLeaseExpired(
      prisma as never,
      assetId,
      uploadedById,
    );

    expect(expired).toBe(true);
    expect(prisma.brandingAsset.count).toHaveBeenCalledWith({
      where: {
        id: assetId,
        journalId: null,
        uploadedById,
        processingStatus: "FINALIZING",
        finalizationToken: { not: null },
        finalizationLeaseUntil: { lt: expect.any(Date) },
      },
    });

    const query = prisma.brandingAsset.count.mock.calls[0][0];
    expect(
      query.where.finalizationLeaseUntil.lt.getTime(),
    ).toBeGreaterThanOrEqual(before.getTime());

    expect(prisma.brandingAsset.updateMany).not.toHaveBeenCalled();
  });

  it("does not identify an active lease as expired", async () => {
    const prisma = setup(0);

    expect(
      await isBrandingFinalizationLeaseExpired(
        prisma as never,
        assetId,
        uploadedById,
      ),
    ).toBe(false);

    expect(prisma.brandingAsset.updateMany).not.toHaveBeenCalled();
  });

  it("requires a non-null ownership token", async () => {
    const prisma = setup(0);

    expect(
      await isBrandingFinalizationLeaseExpired(
        prisma as never,
        assetId,
        uploadedById,
      ),
    ).toBe(false);

    expect(prisma.brandingAsset.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          finalizationToken: { not: null },
        }),
      }),
    );
  });

  it("returns false if Prisma cannot read the lease", async () => {
    const prisma = setup(0);
    prisma.brandingAsset.count.mockRejectedValue(
      new Error("Database unavailable"),
    );

    expect(
      await isBrandingFinalizationLeaseExpired(
        prisma as never,
        assetId,
        uploadedById,
      ),
    ).toBe(false);

    expect(prisma.brandingAsset.updateMany).not.toHaveBeenCalled();
  });
});