import { ConflictException, ForbiddenException } from "@nestjs/common";
import { ManuscriptTransitionService } from "./manuscript-transition.service";

const author = {
  sub: "author-1",
  email: "author@example.org",
  sessionId: "session-1",
  permissions: ["manuscripts.submit"],
  roleKeys: ["AUTHOR"],
  activeRoleKey: "AUTHOR",
  journalIds: ["journal-1"],
};

function transaction(status = "SUBMITTED") {
  return {
    manuscript: {
      findFirst: jest.fn().mockResolvedValue({
        id: "manuscript-1",
        manuscriptId: "26-JEA-0001",
        status,
        currentVersionId: "version-1",
        journalId: "journal-1",
      }),
      update: jest.fn().mockResolvedValue({
        id: "manuscript-1",
        status: "ADMINISTRATIVE_CHECK",
        currentVersionId: "version-1",
      }),
    },
    manuscriptStatusHistory: { create: jest.fn().mockResolvedValue({}) },
    reviewRound: { findFirst: jest.fn().mockResolvedValue(null) },
  };
}

describe("ManuscriptTransitionService", () => {
  const events = {
    record: jest.fn().mockResolvedValue([]),
    dispatch: jest.fn().mockResolvedValue(undefined),
  };
  const service = new ManuscriptTransitionService({} as never, events as never);

  beforeEach(() => jest.clearAllMocks());

  it("rejects a transition when the active role is not permitted", async () => {
    const tx = transaction();
    await expect(
      service.apply(tx as never, {
        manuscriptId: "manuscript-1",
        action: "START_SCREENING",
        actor: author,
        reason: "Begin screening",
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("rejects an action from an invalid current status", async () => {
    const tx = transaction("DRAFT");
    await expect(
      service.apply(tx as never, {
        manuscriptId: "manuscript-1",
        action: "START_SCREENING",
        actor: {
          ...author,
          roleKeys: ["MANAGING_EDITOR"],
          activeRoleKey: "MANAGING_EDITOR",
        },
        reason: "Begin screening",
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("records status history and workflow events for valid actions", async () => {
    const tx = transaction();
    await service.apply(tx as never, {
      manuscriptId: "manuscript-1",
      action: "START_SCREENING",
      actor: {
        ...author,
        roleKeys: ["MANAGING_EDITOR"],
        activeRoleKey: "MANAGING_EDITOR",
      },
      reason: "Begin screening",
    });

    expect(tx.manuscript.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "ADMINISTRATIVE_CHECK" }),
      }),
    );
    expect(tx.manuscriptStatusHistory.create).toHaveBeenCalled();
    expect(events.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: "workflow.start_screening",
        previousValues: { status: "SUBMITTED" },
        newValues: { status: "ADMINISTRATIVE_CHECK" },
      }),
    );
  });
});
