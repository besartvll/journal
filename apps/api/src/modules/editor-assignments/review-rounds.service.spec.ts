import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { ReviewRoundsService } from "./review-rounds.service";

const handlingEditor = {
  sub: "editor-1",
  email: "editor@example.org",
  sessionId: "session-1",
  permissions: [PERMISSIONS.reviewersInvite],
  roleKeys: [ROLE_KEYS.handlingEditor],
  activeRoleKey: ROLE_KEYS.handlingEditor,
  journalIds: ["journal-1"],
};

describe("ReviewRoundsService", () => {
  it("requires the active Handling Editor workspace", async () => {
    const service = new ReviewRoundsService(
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.start(
        "manuscript-1",
        { requiredReviewCount: 2 },
        { ...handlingEditor, activeRoleKey: ROLE_KEYS.managingEditor },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("hides manuscripts not assigned to the active Handling Editor", async () => {
    const tx = {
      manuscript: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    const service = new ReviewRoundsService(
      prisma as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.start("manuscript-1", { requiredReviewCount: 2 }, handlingEditor),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
