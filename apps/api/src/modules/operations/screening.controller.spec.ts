import { NotFoundException } from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { ScreeningController, type ScreeningDto } from "./screening.controller";

const editor = {
  sub: "editor-1",
  email: "editor@example.org",
  sessionId: "session-1",
  permissions: [PERMISSIONS.manuscriptsScreen, PERMISSIONS.manuscriptsReadAll],
  roleKeys: [ROLE_KEYS.managingEditor],
  activeRoleKey: ROLE_KEYS.managingEditor,
  journalIds: ["journal-1"],
};

const screening: ScreeningDto = {
  manuscriptId: "00000000-0000-4000-8000-000000000002",
  completenessPassed: true,
  scopePassed: true,
  anonymizationPassed: true,
  ethicsPassed: true,
  conflictPassed: true,
  plagiarismPassed: true,
  filesPassed: true,
  formattingPassed: true,
  outcome: "PROCEED_TO_REVIEW",
  message: "Screening completed.",
};

describe("ScreeningController", () => {
  it("delegates scoped history reads to ScreeningService", async () => {
    const service = { get: jest.fn().mockResolvedValue([]) };
    const controller = new ScreeningController(service as never);

    await expect(
      controller.get(screening.manuscriptId, editor),
    ).resolves.toEqual([]);
    expect(service.get).toHaveBeenCalledWith(screening.manuscriptId, editor);
  });

  it("does not hide service authorization failures", async () => {
    const service = {
      save: jest.fn().mockRejectedValue(new NotFoundException()),
    };
    const controller = new ScreeningController(service as never);

    await expect(controller.save(screening, editor)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
