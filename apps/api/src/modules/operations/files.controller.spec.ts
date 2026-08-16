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
      manuscript: { findFirst: jest.fn().mockResolvedValue({ id: "m1" }) },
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
        visibility: { in: ["REVIEWER_VISIBLE", "PUBLIC"] },
        category: {
          in: ["ANONYMOUS_MANUSCRIPT", "ANONYMOUS_SUPPLEMENTARY"],
        },
        processingStatus: "APPROVED",
        reviewerApprovedAt: { not: null },
      },
      orderBy: { uploadedAt: "desc" },
    });
  });

  it("preserves reviewer visibility when another role grants broader reads", async () => {
    const prisma = {
      manuscript: { findFirst: jest.fn().mockResolvedValue({ id: "m1" }) },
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
        visibility: { in: ["REVIEWER_VISIBLE", "PUBLIC"] },
        category: {
          in: ["ANONYMOUS_MANUSCRIPT", "ANONYMOUS_SUPPLEMENTARY"],
        },
        processingStatus: "APPROVED",
        reviewerApprovedAt: { not: null },
      },
      orderBy: { uploadedAt: "desc" },
    });
  });

  it("returns a reviewer-specific payload without author-identifying metadata", async () => {
    const prisma = {
      manuscript: { findFirst: jest.fn().mockResolvedValue({ id: "m1" }) },
      manuscriptFile: {
        findMany: jest.fn().mockResolvedValue([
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
      manuscript: { findFirst: jest.fn().mockResolvedValue({ id: "m1" }) },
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
    const prisma = {
      manuscript: { findFirst: jest.fn().mockResolvedValue({ id: "m1" }) },
      manuscriptFile: {
        findFirst: jest.fn().mockResolvedValue(file),
        update: jest.fn().mockResolvedValue({
          ...file,
          processingStatus: "UPLOADED",
        }),
      },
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
});
