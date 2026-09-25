import { BadRequestException, NotFoundException } from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { ScreeningService } from "./screening.service";

const editor = {
  sub: "editor-1",
  email: "editor@example.org",
  sessionId: "session-1",
  permissions: [PERMISSIONS.manuscriptsScreen],
  roleKeys: [ROLE_KEYS.managingEditor],
  activeRoleKey: ROLE_KEYS.managingEditor,
  journalIds: ["journal-1"],
};

const completeScreening = {
  manuscriptId: "manuscript-1",
  completenessPassed: true,
  scopePassed: true,
  anonymizationPassed: true,
  ethicsPassed: true,
  conflictPassed: true,
  plagiarismPassed: true,
  filesPassed: true,
  formattingPassed: true,
  outcome: "PROCEED_TO_REVIEW" as const,
  message: "Proceed to editor assignment.",
};

describe("ScreeningService", () => {
  it("hides screening history outside the active journal scope", async () => {
    const prisma = {
      manuscript: { findFirst: jest.fn().mockResolvedValue(null) },
      editorialScreening: { findMany: jest.fn() },
    };
    const service = new ScreeningService(
      prisma as never,
      {} as never,
      {} as never,
    );

    await expect(service.get("manuscript-2", editor)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.manuscript.findFirst).toHaveBeenCalledWith({
      where: {
        id: "manuscript-2",
        deletedAt: null,
        journalId: { in: ["journal-1"] },
      },
      select: { id: true },
    });
  });

  it("requires every screening check before reviewer file approval", async () => {
    const tx = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
          status: "ADMINISTRATIVE_CHECK",
          currentVersion: { id: "version-1", files: [] },
          authors: [],
        }),
      },
      editorialScreening: { create: jest.fn() },
      manuscriptFile: { updateMany: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((callback) => callback(tx)),
    };
    const service = new ScreeningService(
      prisma as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.save(
        { ...completeScreening, anonymizationPassed: false },
        editor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.editorialScreening.create).not.toHaveBeenCalled();
    expect(tx.manuscriptFile.updateMany).not.toHaveBeenCalled();
  });

  it("creates a correction draft without cloning previously submitted files", async () => {
    const tx = {
      manuscriptVersion: {
        findFirst: jest.fn().mockResolvedValue({ versionNumber: 1 }),
        create: jest.fn().mockResolvedValue({ id: "version-2" }),
      },
      manuscript: { update: jest.fn() },
      manuscriptFile: { createMany: jest.fn() },
    };
    const service = new ScreeningService({} as never, {} as never, {} as never);
    const createCorrection = (
      service as unknown as {
        createCorrectionVersion: (...args: unknown[]) => Promise<string>;
      }
    ).createCorrectionVersion.bind(service);

    await createCorrection(
      tx,
      {
        id: "manuscript-1",
        manuscriptId: "26-JEA-0001",
        title: "Correctable manuscript",
        abstract: "Abstract",
      },
      {
        metadataSnapshot: { returned: true },
        files: [{ processingStatus: "APPROVED" }],
        versionFiles: [],
      },
      editor,
    );

    expect(tx.manuscriptFile.createMany).not.toHaveBeenCalled();
    expect(tx.manuscript.update).toHaveBeenCalledWith({
      where: { id: "manuscript-1" },
      data: { currentVersionId: "version-2", updatedById: "editor-1" },
    });
  });
});
