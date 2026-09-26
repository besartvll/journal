jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: jest.fn(),
}));

import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { FilesController } from "./files.controller";

const reviewer = {
  sub: "reviewer-user",
  email: "reviewer@example.org",
  sessionId: "session-1",
  permissions: ["manuscripts.view_assigned"],
  roleKeys: ["REVIEWER"],
  activeRoleKey: "REVIEWER",
  journalIds: ["journal-1"],
};

describe("FilesController resource authorization", () => {
  it("signs the native SHA-256 checksum required for upload", async () => {
    const checksum = "ab".repeat(32);
    const checksumBase64 = Buffer.from(checksum, "hex").toString("base64");
    (getSignedUrl as jest.Mock).mockResolvedValue("https://storage/upload");
    const prisma = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          status: "DRAFT",
          currentVersionId: "version-1",
          revisionRequests: [],
        }),
      },
      manuscriptFile: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({
          id: "file-1",
          sizeBytes: 100n,
          storagePath: "expected/object.pdf",
        }),
      },
    };
    const controller = new FilesController(
      prisma as never,
      { log: jest.fn() } as never,
      {} as never,
    );

    const initiated = await controller.initiateUpload(
      "manuscript-1",
      {
        versionId: "version-1",
        filename: "manuscript.pdf",
        mimeType: "application/pdf",
        sizeBytes: 100,
        category: "ANONYMOUS_MANUSCRIPT",
        checksum,
      },
      { ...reviewer, sub: "author-1", activeRoleKey: "AUTHOR" },
    );

    const command = (getSignedUrl as jest.Mock).mock.calls[0][1];
    const options = (getSignedUrl as jest.Mock).mock.calls[0][2];
    expect(command.input.ChecksumSHA256).toBe(checksumBase64);
    expect(options.signableHeaders).toContain("x-amz-checksum-sha256");
    expect(options.unhoistableHeaders).toContain("x-amz-checksum-sha256");
    expect(initiated.headers["x-amz-checksum-sha256"]).toBe(checksumBase64);
  });

  it("hides files for an unassigned manuscript", async () => {
    const prisma = {
      manuscript: { findFirst: jest.fn().mockResolvedValue(null) },
      manuscriptFile: { findMany: jest.fn() },
    };
    const controller = new FilesController(
      prisma as never,
      {} as never,
      {} as never,
    );

    await expect(
      controller.list("manuscript-1", reviewer),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.manuscriptFile.findMany).not.toHaveBeenCalled();
  });

  it("limits assigned reviewers to reviewer-visible and public files", async () => {
    const prisma = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({ id: "m1" }),
        findUnique: jest
          .fn()
          .mockResolvedValue({ currentVersionId: "version-1" }),
      },
      reviewerAssignment: {
        findFirst: jest.fn().mockResolvedValue({ versionId: "version-1" }),
      },
      manuscriptVersionFile: { findMany: jest.fn().mockResolvedValue([]) },
      manuscriptFile: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const controller = new FilesController(
      prisma as never,
      {} as never,
      {} as never,
    );

    await controller.list("manuscript-1", reviewer);

    expect(prisma.manuscriptFile.findMany).toHaveBeenCalledWith({
      where: {
        manuscriptId: "manuscript-1",
        active: true,
        deletedAt: null,
        visibility: { in: ["REVIEWER_VISIBLE", "PUBLIC"] },
        versionId: "version-1",
        category: {
          in: [
            "ANONYMOUS_MANUSCRIPT",
            "ANONYMOUS_SUPPLEMENTARY",
            "CLEAN_REVISION",
          ],
        },
        processingStatus: "APPROVED",
        reviewerApprovedAt: { not: null },
      },
      orderBy: { uploadedAt: "desc" },
    });
  });

  it("preserves reviewer visibility when another role grants broader reads", async () => {
    const prisma = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({ id: "m1" }),
        findUnique: jest
          .fn()
          .mockResolvedValue({ currentVersionId: "version-1" }),
      },
      reviewerAssignment: {
        findFirst: jest.fn().mockResolvedValue({ versionId: "version-1" }),
      },
      manuscriptVersionFile: { findMany: jest.fn().mockResolvedValue([]) },
      manuscriptFile: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const controller = new FilesController(
      prisma as never,
      {} as never,
      {} as never,
    );

    await controller.list("manuscript-1", {
      ...reviewer,
      permissions: ["manuscripts.view_assigned", "manuscripts.view_all"],
      roleKeys: ["REVIEWER"],
    });

    expect(prisma.manuscriptFile.findMany).toHaveBeenCalledWith({
      where: {
        manuscriptId: "manuscript-1",
        active: true,
        deletedAt: null,
        visibility: { in: ["REVIEWER_VISIBLE", "PUBLIC"] },
        versionId: "version-1",
        category: {
          in: [
            "ANONYMOUS_MANUSCRIPT",
            "ANONYMOUS_SUPPLEMENTARY",
            "CLEAN_REVISION",
          ],
        },
        processingStatus: "APPROVED",
        reviewerApprovedAt: { not: null },
      },
      orderBy: { uploadedAt: "desc" },
    });
  });

  it("returns a reviewer-specific payload without author-identifying metadata", async () => {
    const prisma = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({ id: "m1" }),
        findUnique: jest
          .fn()
          .mockResolvedValue({ currentVersionId: "version-1" }),
      },
      reviewerAssignment: {
        findFirst: jest.fn().mockResolvedValue({ versionId: "version-1" }),
      },
      manuscriptVersionFile: { findMany: jest.fn().mockResolvedValue([]) },
      manuscriptFile: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([])
          .mockResolvedValue([
            {
              id: "12345678-1234-4234-8234-123456789012",
              category: "ANONYMOUS_MANUSCRIPT",
              mimeType: "application/pdf",
              sizeBytes: 1024n,
              uploadedAt: new Date(),
              originalFilename: "Jane-Doe-manuscript.pdf",
              uploadedById: "author-1",
              storagePath: "private/author/Jane-Doe-manuscript.pdf",
              checksum: "secret-checksum",
              metadata: { author: "Jane Doe" },
            },
          ]),
      },
    };
    const controller = new FilesController(
      prisma as never,
      {} as never,
      {} as never,
    );

    const files = await controller.list("manuscript-1", reviewer);

    expect(files).toEqual([
      expect.objectContaining({
        id: "12345678-1234-4234-8234-123456789012",
        downloadName: "manuscript.pdf",
      }),
    ]);
    expect(files[0]).not.toHaveProperty("originalFilename");
    expect(files[0]).not.toHaveProperty("uploadedById");
    expect(files[0]).not.toHaveProperty("storagePath");
    expect(files[0]).not.toHaveProperty("checksum");
    expect(files[0]).not.toHaveProperty("metadata");
  });

  it("rejects finalization when the expected storage object is missing", async () => {
    const checksum = "a".repeat(64);
    const prisma = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "m1",
          status: "DRAFT",
          currentVersionId: "version-1",
          revisionRequests: [],
        }),
      },
      manuscriptFile: {
        findFirst: jest.fn().mockResolvedValue({
          id: "file-1",
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          uploadedById: "author-1",
          category: "ANONYMOUS_MANUSCRIPT",
          processingStatus: "PENDING_UPLOAD",
          storagePath: "expected/object.pdf",
          sizeBytes: 100n,
          mimeType: "application/pdf",
          checksum,
        }),
      },
    };
    const storage = {
      headObject: jest.fn().mockRejectedValue(new Error("missing")),
    };
    const controller = new FilesController(
      prisma as never,
      {} as never,
      storage as never,
    );

    await expect(
      controller.finalizeUpload(
        "file-1",
        { checksum, metadataSanitizationConfirmed: true },
        { ...reviewer, sub: "author-1", activeRoleKey: "AUTHOR" },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("finalizes only an object with matching size, type, and checksum", async () => {
    const checksum = "b".repeat(64);
    const file = {
      id: "file-1",
      manuscriptId: "manuscript-1",
      versionId: "version-1",
      uploadedById: "author-1",
      category: "ANONYMOUS_MANUSCRIPT",
      processingStatus: "PENDING_UPLOAD",
      storagePath: "expected/object.pdf",
      sizeBytes: 100n,
      mimeType: "application/pdf",
      checksum,
    };
    const manuscriptFile = {
      findFirst: jest.fn().mockResolvedValue(file),
      update: jest.fn().mockResolvedValue({
        ...file,
        processingStatus: "UPLOADED",
      }),
    };
    const manuscriptVersionFile = {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn(),
      upsert: jest.fn(),
    };
    const prisma = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "m1",
          status: "DRAFT",
          currentVersionId: "version-1",
          revisionRequests: [],
        }),
      },
      manuscriptFile,
      manuscriptVersionFile,
      $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
        callback({ manuscriptFile, manuscriptVersionFile }),
      ),
    };
    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: 100,
        ContentType: "application/pdf",
        Metadata: { sha256: checksum },
      }),
    };
    const controller = new FilesController(
      prisma as never,
      { log: jest.fn() } as never,
      storage as never,
    );

    await expect(
      controller.finalizeUpload(
        "file-1",
        { checksum, metadataSanitizationConfirmed: true },
        { ...reviewer, sub: "author-1", activeRoleKey: "AUTHOR" },
      ),
    ).resolves.toEqual(
      expect.objectContaining({ processingStatus: "UPLOADED" }),
    );
    expect(prisma.manuscriptFile.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ processingStatus: "UPLOADED" }),
      }),
    );
  });

  it("initiates a copyedited manuscript upload as PRODUCTION_ONLY", async () => {
    const checksum = "c".repeat(64);

    (getSignedUrl as jest.Mock).mockResolvedValue(
      "https://storage/copyedited-upload",
    );

    const productionRecord = {
      id: "production-1",
      manuscriptId: "manuscript-1",
      manuscript: {
        currentVersionId: "version-3",
      },
    };

    const createdFile = {
      id: "copyedited-file-1",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      originalFilename: "copyedited-manuscript.docx",
      generatedStorageFilename: "generated-copyedited-manuscript.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeBytes: 1000n,
      checksum,
      uploadedById: "production-editor-1",
      category: "COPYEDITED_MANUSCRIPT",
      visibility: "PRODUCTION_ONLY",
      storagePath:
        "manuscripts/manuscript-1/version-3/production/copyediting/file.docx",
      processingStatus: "PENDING_UPLOAD",
      metadata: {
        productionRecordId: "production-1",
        productionStage: "COPYEDITING",
      },
    };

    const prisma = {
      productionRecord: {
        findFirst: jest.fn().mockResolvedValue(productionRecord),
      },
      manuscriptFile: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue(createdFile),
      },
    };

    const audit = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    const controller = new FilesController(
      prisma as never,
      audit as never,
      {} as never,
    );

    const result = await controller.initiateCopyeditedUpload(
      "manuscript-1",
      {
        filename: "copyedited-manuscript.docx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        sizeBytes: 1000,
        checksum,
      },
      {
        sub: "production-editor-1",
        email: "production.editor@example.org",
        sessionId: "session-1",
        permissions: ["production.manage"],
        roleKeys: ["PRODUCTION_EDITOR"],
        activeRoleKey: "PRODUCTION_EDITOR",
        journalIds: ["journal-1"],
      },
    );

    expect(prisma.manuscriptFile.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        manuscriptId: "manuscript-1",
        versionId: "version-3",
        category: "COPYEDITED_MANUSCRIPT",
        visibility: "PRODUCTION_ONLY",
        processingStatus: "PENDING_UPLOAD",
        uploadedById: "production-editor-1",
        metadata: {
          productionRecordId: "production-1",
          productionStage: "COPYEDITING",
        },
      }),
    });

    expect(result).toEqual(
      expect.objectContaining({
        productionRecordId: "production-1",
        uploadUrl: "https://storage/copyedited-upload",
      }),
    );
  });

  it("rejects PDF for a copyedited manuscript upload", async () => {
    const prisma = {
      productionRecord: {
        findFirst: jest.fn().mockResolvedValue({
          id: "production-1",
          manuscriptId: "manuscript-1",
          manuscript: {
            currentVersionId: "version-3",
          },
        }),
      },
      manuscriptFile: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
    };

    const controller = new FilesController(
      prisma as never,
      {} as never,
      {} as never,
    );

    await expect(
      controller.initiateCopyeditedUpload(
        "manuscript-1",
        {
          filename: "copyedited-manuscript.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1000,
          checksum: "d".repeat(64),
        },
        {
          sub: "production-editor-1",
          email: "production.editor@example.org",
          sessionId: "session-1",
          permissions: ["production.manage"],
          roleKeys: ["PRODUCTION_EDITOR"],
          activeRoleKey: "PRODUCTION_EDITOR",
          journalIds: ["journal-1"],
        },
      ),
    ).rejects.toThrow(
      "The selected file type is not supported for copyediting. Please upload a DOC or DOCX file.",
    );

    expect(prisma.manuscriptFile.create).not.toHaveBeenCalled();
  });

  it("rejects copyedited upload from a non-Production Editor workspace", async () => {
    const prisma = {
      productionRecord: {
        findFirst: jest.fn(),
      },
      manuscriptFile: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
    };

    const controller = new FilesController(
      prisma as never,
      {} as never,
      {} as never,
    );

    await expect(
      controller.initiateCopyeditedUpload(
        "manuscript-1",
        {
          filename: "copyedited.docx",
          mimeType:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          sizeBytes: 1000,
          checksum: "e".repeat(64),
        },
        {
          sub: "author-1",
          email: "author@example.org",
          sessionId: "session-1",
          permissions: ["production.manage"],
          roleKeys: ["AUTHOR"],
          activeRoleKey: "AUTHOR",
          journalIds: ["journal-1"],
        },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.productionRecord.findFirst).not.toHaveBeenCalled();
    expect(prisma.manuscriptFile.create).not.toHaveBeenCalled();
  });

  it("finalizes a verified copyedited manuscript and links it to ProductionRecord", async () => {
    const checksum = "f".repeat(64);

    const file = {
      id: "copyedited-file-1",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      uploadedById: "production-editor-1",
      category: "COPYEDITED_MANUSCRIPT",
      processingStatus: "PENDING_UPLOAD",
      storagePath: "copyedited.docx",
      sizeBytes: 1000n,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      checksum,
      metadata: {
        productionRecordId: "production-1",
        productionStage: "COPYEDITING",
      },
    };

    const manuscriptFile = {
      findFirst: jest.fn().mockResolvedValue(file),
      update: jest.fn().mockResolvedValue({
        ...file,
        processingStatus: "UPLOADED",
      }),
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        manuscript: {
          currentVersionId: "version-3",
        },
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    };

    const prisma = {
      manuscriptFile,
      productionRecord,
      $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
        callback({
          manuscriptFile,
          productionRecord,
        }),
      ),
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: 1000,
        ContentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        Metadata: {
          sha256: checksum,
        },
      }),
    };

    const controller = new FilesController(
      prisma as never,
      { log: jest.fn() } as never,
      storage as never,
    );

    await expect(
      controller.finalizeCopyeditedUpload(
        "copyedited-file-1",
        { checksum },
        {
          sub: "production-editor-1",
          email: "production.editor@example.org",
          sessionId: "session-1",
          permissions: ["production.manage"],
          roleKeys: ["PRODUCTION_EDITOR"],
          activeRoleKey: "PRODUCTION_EDITOR",
          journalIds: ["journal-1"],
        },
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        processingStatus: "UPLOADED",
      }),
    );

    expect(productionRecord.updateMany).toHaveBeenCalledWith({
      where: {
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "COPYEDITING",
      },
      data: {
        copyeditedFileId: "copyedited-file-1",
        copyeditingCompletedAt: expect.any(Date),
        status: "TYPESETTING",
      },
    });
  });

  it("does not link a copyedited manuscript when checksum verification fails", async () => {
    const checksum = "1".repeat(64);

    const file = {
      id: "copyedited-file-1",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      uploadedById: "production-editor-1",
      category: "COPYEDITED_MANUSCRIPT",
      processingStatus: "PENDING_UPLOAD",
      storagePath: "copyedited.docx",
      sizeBytes: 1000n,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      checksum,
      metadata: {
        productionRecordId: "production-1",
      },
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        manuscript: {
          currentVersionId: "version-3",
        },
      }),
      updateMany: jest.fn(),
    };

    const manuscriptFile = {
      findFirst: jest.fn().mockResolvedValue(file),
      update: jest.fn(),
    };

    const prisma = {
      manuscriptFile,
      productionRecord,
      $transaction: jest.fn(),
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: 1000,
        ContentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        Metadata: {
          sha256: "2".repeat(64),
        },
      }),
    };

    const controller = new FilesController(
      prisma as never,
      {} as never,
      storage as never,
    );

    await expect(
      controller.finalizeCopyeditedUpload(
        "copyedited-file-1",
        { checksum },
        {
          sub: "production-editor-1",
          email: "production.editor@example.org",
          sessionId: "session-1",
          permissions: ["production.manage"],
          roleKeys: ["PRODUCTION_EDITOR"],
          activeRoleKey: "PRODUCTION_EDITOR",
          journalIds: ["journal-1"],
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(manuscriptFile.update).not.toHaveBeenCalled();
    expect(productionRecord.updateMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects finalization when Production is no longer in COPYEDITING", async () => {
    const checksum = "3".repeat(64);

    const file = {
      id: "copyedited-file-1",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      uploadedById: "production-editor-1",
      category: "COPYEDITED_MANUSCRIPT",
      processingStatus: "PENDING_UPLOAD",
      storagePath: "copyedited.docx",
      sizeBytes: 1000n,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      checksum,
      metadata: {
        productionRecordId: "production-1",
        productionStage: "COPYEDITING",
      },
    };

    const manuscriptFile = {
      findFirst: jest.fn().mockResolvedValue(file),
      update: jest.fn().mockResolvedValue({
        ...file,
        processingStatus: "UPLOADED",
      }),
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        manuscript: {
          currentVersionId: "version-3",
        },
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    };

    const prisma = {
      manuscriptFile,
      productionRecord,
      $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
        callback({
          manuscriptFile,
          productionRecord,
        }),
      ),
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: 1000,
        ContentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        Metadata: {
          sha256: checksum,
        },
      }),
    };

    const controller = new FilesController(
      prisma as never,
      { log: jest.fn() } as never,
      storage as never,
    );

    await expect(
      controller.finalizeCopyeditedUpload(
        "copyedited-file-1",
        { checksum },
        {
          sub: "production-editor-1",
          email: "production.editor@example.org",
          sessionId: "session-1",
          permissions: ["production.manage"],
          roleKeys: ["PRODUCTION_EDITOR"],
          activeRoleKey: "PRODUCTION_EDITOR",
          journalIds: ["journal-1"],
        },
      ),
    ).rejects.toThrow("Production is no longer in the copyediting stage");

    expect(productionRecord.updateMany).toHaveBeenCalledWith({
      where: {
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "COPYEDITING",
      },
      data: {
        copyeditedFileId: "copyedited-file-1",
        copyeditingCompletedAt: expect.any(Date),
        status: "TYPESETTING",
      },
    });
  });

  it("initiates a typeset manuscript upload as PRODUCTION_ONLY", async () => {
    const checksum = "4".repeat(64);

    (getSignedUrl as jest.Mock).mockResolvedValue(
      "https://storage/typeset-upload",
    );

    const productionRecord = {
      id: "production-1",
      manuscriptId: "manuscript-1",
      copyeditedFileId: "copyedited-file-1",
      manuscript: {
        currentVersionId: "version-3",
      },
      copyeditedFile: {
        id: "copyedited-file-1",
        active: true,
        deletedAt: null,
        processingStatus: "UPLOADED",
        category: "COPYEDITED_MANUSCRIPT",
      },
    };

    const createdFile = {
      id: "typeset-file-1",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      originalFilename: "typeset-manuscript.docx",
      generatedStorageFilename: "generated-typeset-manuscript.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeBytes: 1200n,
      checksum,
      uploadedById: "production-editor-1",
      category: "TYPESET_MANUSCRIPT",
      visibility: "PRODUCTION_ONLY",
      storagePath:
        "manuscripts/manuscript-1/version-3/production/typesetting/file.docx",
      processingStatus: "PENDING_UPLOAD",
      metadata: {
        productionRecordId: "production-1",
        productionStage: "TYPESETTING",
        copyeditedFileId: "copyedited-file-1",
      },
    };

    const manuscriptFile = {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue(createdFile),
    };

    const productionRecordModel = {
      findFirst: jest.fn().mockResolvedValue(productionRecord),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    };

    const prisma = {
      productionRecord: productionRecordModel,
      manuscriptFile,
      $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
        callback({
          manuscriptFile,
          productionRecord: productionRecordModel,
        }),
      ),
    };

    const audit = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    const controller = new FilesController(
      prisma as never,
      audit as never,
      {} as never,
    );

    const result = await controller.initiateTypesetUpload(
      "manuscript-1",
      {
        filename: "typeset-manuscript.docx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        sizeBytes: 1200,
        checksum,
      },
      {
        sub: "production-editor-1",
        email: "production.editor@example.org",
        sessionId: "session-1",
        permissions: ["production.manage"],
        roleKeys: ["PRODUCTION_EDITOR"],
        activeRoleKey: "PRODUCTION_EDITOR",
        journalIds: ["journal-1"],
      },
    );

    expect(manuscriptFile.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        manuscriptId: "manuscript-1",
        versionId: "version-3",
        category: "TYPESET_MANUSCRIPT",
        visibility: "PRODUCTION_ONLY",
        processingStatus: "PENDING_UPLOAD",
        uploadedById: "production-editor-1",
        metadata: {
          productionRecordId: "production-1",
          productionStage: "TYPESETTING",
          copyeditedFileId: "copyedited-file-1",
        },
      }),
    });

    expect(productionRecordModel.updateMany).toHaveBeenCalledWith({
      where: {
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "TYPESETTING",
        copyeditedFileId: "copyedited-file-1",
        typesettingStartedAt: null,
      },
      data: {
        typesettingStartedAt: expect.any(Date),
      },
    });

    expect(result).toEqual(
      expect.objectContaining({
        productionRecordId: "production-1",
        uploadUrl: "https://storage/typeset-upload",
      }),
    );
  });

  it("rejects PDF for a typeset manuscript upload", async () => {
    const productionRecord = {
      id: "production-1",
      manuscriptId: "manuscript-1",
      copyeditedFileId: "copyedited-file-1",
      manuscript: {
        currentVersionId: "version-3",
      },
      copyeditedFile: {
        id: "copyedited-file-1",
        active: true,
        deletedAt: null,
        processingStatus: "UPLOADED",
        category: "COPYEDITED_MANUSCRIPT",
      },
    };

    const manuscriptFile = {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
    };

    const productionRecordModel = {
      findFirst: jest.fn().mockResolvedValue(productionRecord),
      updateMany: jest.fn(),
    };

    const prisma = {
      productionRecord: productionRecordModel,
      manuscriptFile,
      $transaction: jest.fn(),
    };

    const controller = new FilesController(
      prisma as never,
      {} as never,
      {} as never,
    );

    await expect(
      controller.initiateTypesetUpload(
        "manuscript-1",
        {
          filename: "typeset-manuscript.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1200,
          checksum: "5".repeat(64),
        },
        {
          sub: "production-editor-1",
          email: "production.editor@example.org",
          sessionId: "session-1",
          permissions: ["production.manage"],
          roleKeys: ["PRODUCTION_EDITOR"],
          activeRoleKey: "PRODUCTION_EDITOR",
          journalIds: ["journal-1"],
        },
      ),
    ).rejects.toThrow(
      "The selected file type is not supported for technical formatting. Please upload a DOC or DOCX file.",
    );

    expect(manuscriptFile.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects typeset upload without a finalized copyedited manuscript", async () => {
    const prisma = {
      productionRecord: {
        findFirst: jest.fn().mockResolvedValue({
          id: "production-1",
          manuscriptId: "manuscript-1",
          copyeditedFileId: null,
          manuscript: {
            currentVersionId: "version-3",
          },
          copyeditedFile: null,
        }),
      },
      manuscriptFile: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    const controller = new FilesController(
      prisma as never,
      {} as never,
      {} as never,
    );

    await expect(
      controller.initiateTypesetUpload(
        "manuscript-1",
        {
          filename: "typeset-manuscript.docx",
          mimeType:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          sizeBytes: 1200,
          checksum: "6".repeat(64),
        },
        {
          sub: "production-editor-1",
          email: "production.editor@example.org",
          sessionId: "session-1",
          permissions: ["production.manage"],
          roleKeys: ["PRODUCTION_EDITOR"],
          activeRoleKey: "PRODUCTION_EDITOR",
          journalIds: ["journal-1"],
        },
      ),
    ).rejects.toThrow(
      "A finalized copyedited manuscript is required before technical formatting can begin.",
    );

    expect(prisma.manuscriptFile.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("finalizes a verified typeset manuscript and links it to ProductionRecord", async () => {
    const checksum = "7".repeat(64);

    const file = {
      id: "typeset-file-1",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      uploadedById: "production-editor-1",
      category: "TYPESET_MANUSCRIPT",
      processingStatus: "PENDING_UPLOAD",
      storagePath: "typeset.docx",
      sizeBytes: 1200n,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      checksum,
      metadata: {
        productionRecordId: "production-1",
        productionStage: "TYPESETTING",
        copyeditedFileId: "copyedited-file-1",
      },
    };

    const manuscriptFile = {
      findFirst: jest.fn().mockResolvedValue(file),
      update: jest.fn().mockResolvedValue({
        ...file,
        processingStatus: "UPLOADED",
      }),
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        copyeditedFileId: "copyedited-file-1",
        manuscript: {
          currentVersionId: "version-3",
        },
        copyeditedFile: {
          id: "copyedited-file-1",
          active: true,
          deletedAt: null,
          processingStatus: "UPLOADED",
          category: "COPYEDITED_MANUSCRIPT",
        },
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    };

    const prisma = {
      manuscriptFile,
      productionRecord,
      $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
        callback({
          manuscriptFile,
          productionRecord,
        }),
      ),
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: 1200,
        ContentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        Metadata: {
          sha256: checksum,
        },
      }),
    };

    const controller = new FilesController(
      prisma as never,
      { log: jest.fn() } as never,
      storage as never,
    );

    await expect(
      controller.finalizeTypesetUpload(
        "typeset-file-1",
        { checksum },
        {
          sub: "production-editor-1",
          email: "production.editor@example.org",
          sessionId: "session-1",
          permissions: ["production.manage"],
          roleKeys: ["PRODUCTION_EDITOR"],
          activeRoleKey: "PRODUCTION_EDITOR",
          journalIds: ["journal-1"],
        },
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        processingStatus: "UPLOADED",
      }),
    );

    expect(productionRecord.updateMany).toHaveBeenCalledWith({
      where: {
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "TYPESETTING",
        copyeditedFileId: "copyedited-file-1",
      },
      data: {
        typesetFileId: "typeset-file-1",
        typesettingCompletedAt: expect.any(Date),
        status: "PROOFREADING",
        proofreadFileId: null,
        proofreadingStartedAt: null,
        proofreadingCompletedAt: null,
      },
    });
  });

  it("does not link a typeset manuscript when checksum verification fails", async () => {
    const checksum = "8".repeat(64);

    const file = {
      id: "typeset-file-1",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      uploadedById: "production-editor-1",
      category: "TYPESET_MANUSCRIPT",
      processingStatus: "PENDING_UPLOAD",
      storagePath: "typeset.docx",
      sizeBytes: 1200n,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      checksum,
      metadata: {
        productionRecordId: "production-1",
      },
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        copyeditedFileId: "copyedited-file-1",
        manuscript: {
          currentVersionId: "version-3",
        },
        copyeditedFile: {
          id: "copyedited-file-1",
          active: true,
          deletedAt: null,
          processingStatus: "UPLOADED",
          category: "COPYEDITED_MANUSCRIPT",
        },
      }),
      updateMany: jest.fn(),
    };

    const manuscriptFile = {
      findFirst: jest.fn().mockResolvedValue(file),
      update: jest.fn(),
    };

    const prisma = {
      manuscriptFile,
      productionRecord,
      $transaction: jest.fn(),
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: 1200,
        ContentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        Metadata: {
          sha256: "9".repeat(64),
        },
      }),
    };

    const controller = new FilesController(
      prisma as never,
      {} as never,
      storage as never,
    );

    await expect(
      controller.finalizeTypesetUpload(
        "typeset-file-1",
        { checksum },
        {
          sub: "production-editor-1",
          email: "production.editor@example.org",
          sessionId: "session-1",
          permissions: ["production.manage"],
          roleKeys: ["PRODUCTION_EDITOR"],
          activeRoleKey: "PRODUCTION_EDITOR",
          journalIds: ["journal-1"],
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(manuscriptFile.update).not.toHaveBeenCalled();
    expect(productionRecord.updateMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects typeset finalization when Production stage changes", async () => {
    const checksum = "a".repeat(64);

    const file = {
      id: "typeset-file-1",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      uploadedById: "production-editor-1",
      category: "TYPESET_MANUSCRIPT",
      processingStatus: "PENDING_UPLOAD",
      storagePath: "typeset.docx",
      sizeBytes: 1200n,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      checksum,
      metadata: {
        productionRecordId: "production-1",
        productionStage: "TYPESETTING",
        copyeditedFileId: "copyedited-file-1",
      },
    };

    const manuscriptFile = {
      findFirst: jest.fn().mockResolvedValue(file),
      update: jest.fn().mockResolvedValue({
        ...file,
        processingStatus: "UPLOADED",
      }),
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        copyeditedFileId: "copyedited-file-1",
        manuscript: {
          currentVersionId: "version-3",
        },
        copyeditedFile: {
          id: "copyedited-file-1",
          active: true,
          deletedAt: null,
          processingStatus: "UPLOADED",
          category: "COPYEDITED_MANUSCRIPT",
        },
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    };

    const prisma = {
      manuscriptFile,
      productionRecord,
      $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
        callback({
          manuscriptFile,
          productionRecord,
        }),
      ),
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: 1200,
        ContentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        Metadata: {
          sha256: checksum,
        },
      }),
    };

    const controller = new FilesController(
      prisma as never,
      { log: jest.fn() } as never,
      storage as never,
    );

    await expect(
      controller.finalizeTypesetUpload(
        "typeset-file-1",
        { checksum },
        {
          sub: "production-editor-1",
          email: "production.editor@example.org",
          sessionId: "session-1",
          permissions: ["production.manage"],
          roleKeys: ["PRODUCTION_EDITOR"],
          activeRoleKey: "PRODUCTION_EDITOR",
          journalIds: ["journal-1"],
        },
      ),
    ).rejects.toThrow(
      "The typeset manuscript cannot be finalized because the manuscript is no longer in the technical formatting stage.",
    );

    expect(productionRecord.updateMany).toHaveBeenCalledWith({
      where: {
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "TYPESETTING",
        copyeditedFileId: "copyedited-file-1",
      },
      data: {
        typesetFileId: "typeset-file-1",
        typesettingCompletedAt: expect.any(Date),
        status: "PROOFREADING",
        proofreadFileId: null,
        proofreadingStartedAt: null,
        proofreadingCompletedAt: null,
      },
    });
  });

  it("finalizes an initial production proof after typesetting", async () => {
    const checksum = "b".repeat(64);

    const file = {
      id: "proof-file-1",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      uploadedById: "production-editor-1",
      category: "PROOF",
      processingStatus: "PENDING_UPLOAD",
      storagePath: "proof.pdf",
      sizeBytes: 900n,
      mimeType: "application/pdf",
      checksum,
      metadata: {
        productionRecordId: "production-1",
        productionStage: "PROOF_PREPARATION",
        typesetFileId: "typeset-file-1",
      },
    };

    const manuscriptFile = {
      findFirst: jest.fn().mockResolvedValue(file),
      update: jest.fn().mockResolvedValue({
        ...file,
        processingStatus: "UPLOADED",
      }),
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "TYPESETTING",
        typesetFileId: "typeset-file-1",
        manuscript: {
          currentVersionId: "version-3",
        },
        typesetFile: {
          id: "typeset-file-1",
          active: true,
          deletedAt: null,
          processingStatus: "UPLOADED",
          category: "TYPESET_MANUSCRIPT",
        },
      }),
      updateMany: jest.fn().mockResolvedValue({
        count: 1,
      }),
    };

    const prisma = {
      manuscriptFile,
      productionRecord,
      $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
        callback({
          manuscriptFile,
          productionRecord,
        }),
      ),
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: 900,
        ContentType: "application/pdf",
        Metadata: {
          sha256: checksum,
        },
      }),
    };

    const controller = new FilesController(
      prisma as never,
      { log: jest.fn() } as never,
      storage as never,
    );

    await expect(
      controller.finalizeProofUpload(
        "proof-file-1",
        { checksum },
        {
          sub: "production-editor-1",
          email: "production.editor@example.org",
          sessionId: "session-1",
          permissions: ["production.manage"],
          roleKeys: ["PRODUCTION_EDITOR"],
          activeRoleKey: "PRODUCTION_EDITOR",
          journalIds: ["journal-1"],
        },
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        processingStatus: "UPLOADED",
      }),
    );

    expect(productionRecord.updateMany).toHaveBeenCalledWith({
      where: {
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "TYPESETTING",
        typesetFileId: "typeset-file-1",
      },
      data: {
        proofFileId: "proof-file-1",
        proofCorrectionsFileId: undefined,
        status: "PROOFS",
        proofsSentAt: null,
        authorProofStatus: "NOT_SENT",
        authorProofRespondedAt: null,
        authorProofApprovedAt: null,
        authorCorrectionNotes: null,
        authorAnnotatedProofFileId: null,
      },
    });
  });

  it("finalizes a corrected proof after author corrections", async () => {
    const checksum = "c".repeat(64);

    const file = {
      id: "proof-file-corrected",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      uploadedById: "production-editor-1",
      category: "PROOF",
      processingStatus: "PENDING_UPLOAD",
      storagePath: "proof-corrected.pdf",
      sizeBytes: 950n,
      mimeType: "application/pdf",
      checksum,
      metadata: {
        productionRecordId: "production-1",
        productionStage: "PROOF_PREPARATION",
        typesetFileId: "typeset-file-1",
      },
    };

    const manuscriptFile = {
      findFirst: jest.fn().mockResolvedValue(file),
      update: jest.fn().mockResolvedValue({
        ...file,
        processingStatus: "UPLOADED",
      }),
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "CORRECTIONS_RECEIVED",
        typesetFileId: "typeset-file-1",
        manuscript: {
          currentVersionId: "version-3",
        },
        typesetFile: {
          id: "typeset-file-1",
          active: true,
          deletedAt: null,
          processingStatus: "UPLOADED",
          category: "TYPESET_MANUSCRIPT",
        },
      }),
      updateMany: jest.fn().mockResolvedValue({
        count: 1,
      }),
    };

    const prisma = {
      manuscriptFile,
      productionRecord,
      $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
        callback({
          manuscriptFile,
          productionRecord,
        }),
      ),
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: 950,
        ContentType: "application/pdf",
        Metadata: {
          sha256: checksum,
        },
      }),
    };

    const controller = new FilesController(
      prisma as never,
      { log: jest.fn() } as never,
      storage as never,
    );

    await expect(
      controller.finalizeProofUpload(
        "proof-file-corrected",
        { checksum },
        {
          sub: "production-editor-1",
          email: "production.editor@example.org",
          sessionId: "session-1",
          permissions: ["production.manage"],
          roleKeys: ["PRODUCTION_EDITOR"],
          activeRoleKey: "PRODUCTION_EDITOR",
          journalIds: ["journal-1"],
        },
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        processingStatus: "UPLOADED",
      }),
    );

    expect(productionRecord.updateMany).toHaveBeenCalledWith({
      where: {
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "CORRECTIONS_RECEIVED",
        typesetFileId: "typeset-file-1",
      },
      data: {
        proofFileId: "proof-file-corrected",
        proofCorrectionsFileId: "proof-file-corrected",
        status: "PROOFS",
        proofsSentAt: null,
        authorProofStatus: "NOT_SENT",
        authorProofRespondedAt: null,
        authorProofApprovedAt: null,
        authorCorrectionNotes: null,
        authorAnnotatedProofFileId: null,
      },
    });
  });
});
