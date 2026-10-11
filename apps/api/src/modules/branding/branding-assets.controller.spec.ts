import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import type { RequestUser } from "../../common/current-user.decorator";
import { BrandingAssetsController } from "./branding-assets.controller";

function makeUser(
  role: string,
  overrides: Partial<RequestUser> = {},
): RequestUser {
  return {
    sub: "test-user",
    email: "test@example.org",
    sessionId: "test-session",
    permissions: ["settings.manage"],
    roleKeys: [role],
    activeRoleKey: role,
    activeJournalId: null,
    journalIds: [],
    ...overrides,
  };
}

describe("BrandingAssetsController access", () => {
  function setup() {
    const prisma = {
      brandingAsset: {
        create: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
      },
    };

    const audit = {
      log: jest.fn(),
    };

    const storage = {
      headObject: jest.fn(),
      getObjectBuffer: jest.fn(),
    };

    const controller = new BrandingAssetsController(
      prisma as never,
      audit as never,
      storage as never,
    );

    return { controller, prisma, audit, storage };
  }

  const initiateDto = {
    filename: "logo.png",
    kind: "LOGO" as const,
    mimeType: "image/png" as const,
    sizeBytes: 1024,
    checksum: "a".repeat(64),
  };

  const finalizeDto = {
    checksum: "a".repeat(64),
  };

  it("rejects non-administrators from initiating platform upload", async () => {
    const { controller, prisma } = setup();

    await expect(
      controller.initiatePlatformUpload(
        initiateDto,
        makeUser("MANAGING_EDITOR"),
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.brandingAsset.create).not.toHaveBeenCalled();
  });

  it("rejects administrators using a non-admin active role", async () => {
    const { controller, prisma } = setup();

    const user = makeUser("REGISTERED_USER", {
      roleKeys: ["SYSTEM_ADMINISTRATOR", "REGISTERED_USER"],
    });

    await expect(
      controller.initiatePlatformUpload(initiateDto, user),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.brandingAsset.create).not.toHaveBeenCalled();
  });

  it("rejects non-administrators from finalizing platform upload", async () => {
    const { controller, prisma } = setup();

    await expect(
      controller.finalizePlatformUpload(
        "asset-1",
        finalizeDto,
        makeUser("MANAGING_EDITOR"),
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.brandingAsset.findFirst).not.toHaveBeenCalled();
  });

  it("rejects finalization by a different uploader", async () => {
    const { controller, prisma } = setup();

    prisma.brandingAsset.findFirst.mockResolvedValue(null);

    await expect(
      controller.finalizePlatformUpload(
        "asset-1",
        finalizeDto,
        makeUser("SYSTEM_ADMINISTRATOR"),
      ),
    ).rejects.toThrow(NotFoundException);

    expect(prisma.brandingAsset.findFirst).toHaveBeenCalledWith({
      where: {
        id: "asset-1",
        journalId: null,
        uploadedById: "test-user",
      },
    });
  });

  it("rejects finalization of an already finalized asset", async () => {
    const { controller, prisma } = setup();

    prisma.brandingAsset.findFirst.mockResolvedValue({
      id: "asset-1",
      processingStatus: "READY",
      uploadedById: "test-user",
      journalId: null,
    });

    await expect(
      controller.finalizePlatformUpload(
        "asset-1",
        finalizeDto,
        makeUser("SYSTEM_ADMINISTRATOR"),
      ),
    ).rejects.toThrow(ConflictException);

    expect(prisma.brandingAsset.updateMany).not.toHaveBeenCalled();
  });
});

describe("BrandingAssetsController finalization", () => {
  async function setup() {
    const sharp = (await import("sharp")).default;
    const { createHash } = await import("node:crypto");

    const buffer = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 4,
        background: "#042B4A",
      },
    }).png().toBuffer();

    const checksum = createHash("sha256")
      .update(buffer)
      .digest("hex");

    const asset = {
      id: "asset-1",
      journalId: null,
      uploadedById: "test-user",
      kind: "LOGO",
      mimeType: "image/png",
      sizeBytes: BigInt(buffer.length),
      checksum,
      storagePath: "branding/platform/logo/test.png",
      processingStatus: "PENDING_UPLOAD",
    };

    const prisma = {
      brandingAsset: {
        findFirst: jest.fn().mockResolvedValue(asset),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    const audit = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: buffer.length,
        ContentType: "image/png",
        Metadata: { sha256: checksum },
      }),
      getObjectBuffer: jest.fn().mockResolvedValue(buffer),
      putObjectBuffer: jest.fn().mockResolvedValue(undefined),
      deleteObject: jest.fn().mockResolvedValue(undefined),
    };

    const controller = new BrandingAssetsController(
      prisma as never,
      audit as never,
      storage as never,
    );

    return {
      controller,
      prisma,
      audit,
      storage,
      asset,
      checksum,
    };
  }

  it("finalizes a valid uploaded image as READY using its ownership token", async () => {
    const { controller, prisma, audit, storage, asset, checksum } = await setup();

    const result = await controller.finalizePlatformUpload(
      "asset-1",
      { checksum },
      makeUser("SYSTEM_ADMINISTRATOR"),
    );

    expect(result.processingStatus).toBe("READY");
    expect(prisma.brandingAsset.updateMany).toHaveBeenCalledTimes(2);

    const claim = prisma.brandingAsset.updateMany.mock.calls[0][0];
    const token = claim.data.finalizationToken as string;

    expect(token).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    expect(claim).toEqual({
      where: {
        id: "asset-1",
        journalId: null,
        uploadedById: "test-user",
        storagePath: asset.storagePath,
        processingStatus: "PENDING_UPLOAD",
        finalizationToken: null,
      },
      data: {
        processingStatus: "FINALIZING",
        finalizationToken: token,
        finalizationLeaseUntil: expect.any(Date),
      },
    });

    expect(storage.putObjectBuffer).toHaveBeenCalledWith(
      expect.stringMatching(
        /^branding\/verified\/platform\/asset-1\/[a-f0-9-]+\.png$/,
      ),
      expect.any(Buffer),
      "image/png",
      { sha256: checksum },
    );

    const verifiedPath =
      storage.putObjectBuffer.mock.calls[0][0] as string;

    expect(verifiedPath).not.toBe(asset.storagePath);

    expect(prisma.brandingAsset.updateMany).toHaveBeenNthCalledWith(
      2,
      {
        where: {
          id: "asset-1",
          journalId: null,
          uploadedById: "test-user",
          processingStatus: "FINALIZING",
          storagePath: asset.storagePath,
          finalizationToken: token,
          finalizationLeaseUntil: {
            gt: expect.any(Date),
          },
        },
        data: {
          storagePath: verifiedPath,
          processingStatus: "READY",
          finalizationToken: null,
          finalizationLeaseUntil: null,
        },
      },
    );

    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "branding.asset_upload_finalized",
        entityType: "BrandingAsset",
        entityId: "asset-1",
      }),
    );
  });
  it("rejects a missing object in MinIO", async () => {
    const { controller, prisma, storage, checksum } = await setup();

    storage.headObject.mockRejectedValue(new Error("Not found"));

    await expect(
      controller.finalizePlatformUpload(
        "asset-1",
        { checksum },
        makeUser("SYSTEM_ADMINISTRATOR"),
      ),
    ).rejects.toThrow();

    expect(prisma.brandingAsset.updateMany).not.toHaveBeenCalled();
  });

  it("rejects an incorrect object size", async () => {
    const { controller, prisma, storage, checksum } = await setup();

    storage.headObject.mockResolvedValue({
      ContentLength: 99999,
      ContentType: "image/png",
      Metadata: { sha256: checksum },
    });

    await expect(
      controller.finalizePlatformUpload(
        "asset-1",
        { checksum },
        makeUser("SYSTEM_ADMINISTRATOR"),
      ),
    ).rejects.toThrow();

    expect(prisma.brandingAsset.updateMany).not.toHaveBeenCalled();
  });

  it("rejects an incorrect checksum", async () => {
    const { controller, prisma } = await setup();

    await expect(
      controller.finalizePlatformUpload(
        "asset-1",
        { checksum: "0".repeat(64) },
        makeUser("SYSTEM_ADMINISTRATOR"),
      ),
    ).rejects.toThrow();

    expect(prisma.brandingAsset.updateMany).not.toHaveBeenCalled();
  });

  it("rejects invalid image content", async () => {
    const { controller, prisma, storage, asset, checksum } = await setup();

    const invalid = Buffer.alloc(Number(asset.sizeBytes));

    storage.getObjectBuffer.mockResolvedValue(invalid);

    await expect(
      controller.finalizePlatformUpload(
        "asset-1",
        { checksum },
        makeUser("SYSTEM_ADMINISTRATOR"),
      ),
    ).rejects.toThrow();

    expect(prisma.brandingAsset.updateMany).not.toHaveBeenCalled();
  });

  it("rejects concurrent finalization", async () => {
    const { controller, prisma, checksum } = await setup();

    prisma.brandingAsset.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      controller.finalizePlatformUpload(
        "asset-1",
        { checksum },
        makeUser("SYSTEM_ADMINISTRATOR"),
      ),
    ).rejects.toThrow(ConflictException);

    expect(prisma.brandingAsset.updateMany).toHaveBeenCalledTimes(1);
  });
});


describe("BrandingAssetsController storage failures", () => {
  async function setup() {
    const sharp = (await import("sharp")).default;
    const { createHash } = await import("node:crypto");

    const buffer = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 4,
        background: "#042B4A",
      },
    }).png().toBuffer();

    const checksum = createHash("sha256")
      .update(buffer)
      .digest("hex");

    const asset = {
      id: "asset-1",
      journalId: null,
      uploadedById: "test-user",
      kind: "LOGO",
      mimeType: "image/png",
      sizeBytes: BigInt(buffer.length),
      checksum,
      storagePath: "branding/platform/logo/test.png",
      processingStatus: "PENDING_UPLOAD",
    };

    const prisma = {
      brandingAsset: {
        findFirst: jest.fn().mockResolvedValue(asset),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    const audit = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: buffer.length,
        ContentType: "image/png",
        Metadata: { sha256: checksum },
      }),
      getObjectBuffer: jest.fn().mockResolvedValue(buffer),
      putObjectBuffer: jest.fn().mockResolvedValue(undefined),
      deleteObject: jest.fn().mockResolvedValue(undefined),
    };

    const controller = new BrandingAssetsController(
      prisma as never,
      audit as never,
      storage as never,
    );

    return { controller, prisma, audit, storage, checksum };
  }

  it("releases the ownership token when verified storage fails", async () => {
    const { controller, prisma, audit, storage, checksum } = await setup();

    storage.putObjectBuffer.mockRejectedValue(
      new Error("MinIO unavailable"),
    );

    await expect(
      controller.finalizePlatformUpload(
        "asset-1",
        { checksum },
        makeUser("SYSTEM_ADMINISTRATOR"),
      ),
    ).rejects.toThrow();

    expect(prisma.brandingAsset.updateMany).toHaveBeenCalledTimes(2);

    const claim = prisma.brandingAsset.updateMany.mock.calls[0][0];
    const token = claim.data.finalizationToken as string;

    expect(token).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    expect(claim).toEqual({
      where: expect.objectContaining({
        id: "asset-1",
        processingStatus: "PENDING_UPLOAD",
        finalizationToken: null,
      }),
      data: {
        processingStatus: "FINALIZING",
        finalizationToken: token,
        finalizationLeaseUntil: expect.any(Date),
      },
    });

    expect(prisma.brandingAsset.updateMany).toHaveBeenNthCalledWith(
      2,
      {
        where: {
          id: "asset-1",
          journalId: null,
          uploadedById: "test-user",
          storagePath: "branding/platform/logo/test.png",
          processingStatus: "FINALIZING",
          finalizationToken: token,
        },
        data: {
          processingStatus: "PENDING_UPLOAD",
          finalizationToken: null,
          finalizationLeaseUntil: null,
        },
      },
    );

    expect(audit.log).not.toHaveBeenCalled();
  });

  it("preserves verified object when Prisma update outcome is unknown", async () => {
    const { controller, prisma, storage, checksum } = await setup();

    prisma.brandingAsset.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockRejectedValueOnce(new Error("Database unavailable"));

    await expect(
      controller.finalizePlatformUpload(
        "asset-1",
        { checksum },
        makeUser("SYSTEM_ADMINISTRATOR"),
      ),
    ).rejects.toThrow("Database unavailable");

    expect(storage.putObjectBuffer).toHaveBeenCalledTimes(1);
    expect(storage.deleteObject).not.toHaveBeenCalled();
    expect(prisma.brandingAsset.updateMany).toHaveBeenCalledTimes(2);
  });

  it("rejects finalization when the ownership lease has expired", async () => {
    const { controller, prisma, audit, storage, checksum } = await setup();

    prisma.brandingAsset.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    await expect(
      controller.finalizePlatformUpload(
        "asset-1",
        { checksum },
        makeUser("SYSTEM_ADMINISTRATOR"),
      ),
    ).rejects.toThrow(ConflictException);

    expect(prisma.brandingAsset.updateMany).toHaveBeenCalledTimes(2);

    const claim = prisma.brandingAsset.updateMany.mock.calls[0][0];
    const token = claim.data.finalizationToken as string;

    expect(prisma.brandingAsset.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: expect.objectContaining({
          processingStatus: "FINALIZING",
          finalizationToken: token,
          finalizationLeaseUntil: {
            gt: expect.any(Date),
          },
        }),
      }),
    );

    expect(storage.putObjectBuffer).toHaveBeenCalledTimes(1);
    expect(storage.deleteObject).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
  it("preserves verified object when finalization returns a conflict", async () => {
    const { controller, prisma, storage, checksum } = await setup();

    prisma.brandingAsset.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    await expect(
      controller.finalizePlatformUpload(
        "asset-1",
        { checksum },
        makeUser("SYSTEM_ADMINISTRATOR"),
      ),
    ).rejects.toThrow(ConflictException);

    expect(storage.putObjectBuffer).toHaveBeenCalledTimes(1);
    expect(storage.deleteObject).not.toHaveBeenCalled();
    expect(prisma.brandingAsset.updateMany).toHaveBeenCalledTimes(2);
  });
});
