import { NotFoundException } from "@nestjs/common";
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
    const controller = new FilesController(prisma as never, {} as never);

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
    const controller = new FilesController(prisma as never, {} as never);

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
    const controller = new FilesController(prisma as never, {} as never);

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
});
