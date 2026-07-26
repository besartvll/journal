import { NotFoundException } from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { ScreeningController } from "./screening.controller";

const editor = {
  sub: "editor-1",
  email: "editor@example.org",
  sessionId: "session-1",
  permissions: [PERMISSIONS.manuscriptsScreen, PERMISSIONS.manuscriptsReadAll],
  roleKeys: [ROLE_KEYS.managingEditor],
  activeRoleKey: ROLE_KEYS.managingEditor,
  journalIds: ["journal-1"],
};

describe("ScreeningController resource authorization", () => {
  it("hides screening history outside the editor's journals", async () => {
    const prisma = {
      manuscript: { findFirst: jest.fn().mockResolvedValue(null) },
      auditLog: { findMany: jest.fn() },
    };
    const controller = new ScreeningController(prisma as never);

    await expect(controller.get("manuscript-2", editor)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.auditLog.findMany).not.toHaveBeenCalled();
    expect(prisma.manuscript.findFirst).toHaveBeenCalledWith({
      where: {
        id: "manuscript-2",
        deletedAt: null,
        journalId: { in: ["journal-1"] },
      },
      select: { id: true },
    });
  });

  it("does not mutate an out-of-scope manuscript", async () => {
    const prisma = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
      },
      auditLog: { create: jest.fn() },
    };
    const controller = new ScreeningController(prisma as never);

    await expect(
      controller.save(
        {
          manuscriptId: "manuscript-2",
          checklistResults: [],
          decision: "Pass",
        },
        editor,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.manuscript.update).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});
