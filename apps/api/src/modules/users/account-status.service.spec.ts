import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import { AccountStatusService } from "./account-status.service";

const actor = {
  sub: "admin-1",
  sessionId: "session-1",
  activeRoleKey: "SYSTEM_ADMINISTRATOR",
};
function setup(active = true, administrator = false) {
  const tx = {
    user: {
      findFirst: jest.fn().mockResolvedValue({
        id: "user-1",
        active,
        email: "user@example.org",
        fullName: "User",
        roles: administrator ? [{ id: "admin-role" }] : [],
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    userSession: { updateMany: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const prisma = { $transaction: jest.fn(async (callback) => callback(tx)) };
  const communications = {
    sendJournalEmail: jest.fn().mockResolvedValue(undefined),
  };
  return {
    service: new AccountStatusService(prisma as never, communications as never),
    tx,
    communications,
  };
}

describe("Administrative account status", () => {
  it("requires the active administrator role", async () => {
    const { service, tx } = setup();
    await expect(
      service.update("user-1", { active: false, reason: "Test reason" }, {
        ...actor,
        activeRoleKey: "MANAGING_EDITOR",
      } as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });
  it("blocks self changes and administrator deactivation", async () => {
    const { service, tx } = setup(true, true);
    await expect(
      service.update(
        "admin-1",
        { active: false, reason: "Test reason" },
        actor as never,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.update(
        "user-1",
        { active: false, reason: "Test reason" },
        actor as never,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });
  it("atomically revokes sessions and records audit, then queues the owner's email", async () => {
    const { service, tx, communications } = setup();
    await expect(
      service.update(
        "user-1",
        { active: false, reason: "Administrative request" },
        actor as never,
      ),
    ).resolves.toEqual({
      id: "user-1",
      active: false,
      changed: true,
      notificationQueued: true,
    });
    expect(tx.userSession.updateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "user.account_status_changed",
          metadata: expect.objectContaining({
            reason: "Administrative request",
          }),
        }),
      }),
    );
    expect(communications.sendJournalEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "ACCOUNT_STATUS_CHANGED",
        toEmail: "user@example.org",
      }),
    );
  });
  it("sends no email and makes no writes for unchanged status", async () => {
    const { service, tx, communications } = setup(false);
    await service.update(
      "user-1",
      { active: false, reason: "Administrative request" },
      actor as never,
    );
    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
    expect(communications.sendJournalEmail).not.toHaveBeenCalled();
  });
  it("reactivates without restoring revoked sessions", async () => {
    const { service, tx, communications } = setup(false);
    await service.update(
      "user-1",
      { active: true, reason: "Administrative request" },
      actor as never,
    );
    expect(tx.userSession.updateMany).not.toHaveBeenCalled();
    expect(communications.sendJournalEmail).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Your account has been reactivated" }),
    );
  });
  it("does not notify for a concurrent status conflict", async () => {
    const { service, tx, communications } = setup();
    tx.user.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.update(
        "user-1",
        { active: false, reason: "Administrative request" },
        actor as never,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(communications.sendJournalEmail).not.toHaveBeenCalled();
  });
  it("preserves the completed status change if email queuing fails", async () => {
    const { service, communications } = setup();
    communications.sendJournalEmail.mockRejectedValue(
      new Error("Queue unavailable"),
    );
    const warning = jest.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(
        service.update(
          "user-1",
          { active: false, reason: "Administrative request" },
          actor as never,
        ),
      ).resolves.toEqual(
        expect.objectContaining({ changed: true, notificationQueued: false }),
      );
    } finally {
      warning.mockRestore();
    }
  });
});
