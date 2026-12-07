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
        emailVerifiedAt: null,
        email: "user@example.org",
        fullName: "User",
        roles: administrator ? [{ id: "admin-role" }] : [],
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    emailVerificationToken: { updateMany: jest.fn() },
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

describe("Last-resort administrative email verification", () => {
  const dto = {
    email: "user@example.org",
    reason: "Confirmed using an independent institutional channel",
    ownershipConfirmedAfterResend: true,
  };

  it.each([
    { activeRoleKey: "MANAGING_EDITOR", activeJournalId: null },
    { activeRoleKey: "SYSTEM_ADMINISTRATOR", activeJournalId: "journal-1" },
  ])(
    "rejects a non-global administrator even with users access: %j",
    async (workspace) => {
      const { service, tx } = setup();
      await expect(
        service.manuallyVerifyEmail("user-1", dto, {
          ...actor,
          ...workspace,
        } as never),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(tx.user.findFirst).not.toHaveBeenCalled();
    },
  );

  it("requires explicit confirmation, a reason and another user's account", async () => {
    const { service, tx } = setup();
    for (const [id, request] of [
      ["user-1", { ...dto, ownershipConfirmedAfterResend: false }],
      ["user-1", { ...dto, reason: "     " }],
      ["admin-1", dto],
    ] as const) {
      await expect(
        service.manuallyVerifyEmail(id, request, actor as never),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(tx.user.findFirst).not.toHaveBeenCalled();
  });

  it("rejects inactive accounts and addresses that changed", async () => {
    const inactive = setup(false);
    await expect(
      inactive.service.manuallyVerifyEmail("user-1", dto, actor as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(inactive.tx.user.updateMany).not.toHaveBeenCalled();

    const { service, tx } = setup();
    await expect(
      service.manuallyVerifyEmail(
        "user-1",
        { ...dto, email: "old@example.org" },
        actor as never,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it("verifies the exact active account, retires links and audits without sending email", async () => {
    const { service, tx, communications } = setup();
    const result = await service.manuallyVerifyEmail(
      "user-1",
      dto,
      actor as never,
    );
    expect(result).toEqual({
      changed: true,
      emailVerifiedAt: expect.any(Date),
    });
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: "user-1",
        email: dto.email,
        active: true,
        deletedAt: null,
        emailVerifiedAt: null,
      },
      data: { emailVerifiedAt: result.emailVerifiedAt },
    });
    expect(tx.emailVerificationToken.updateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", usedAt: null },
      data: { usedAt: result.emailVerifiedAt },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: actor.sub,
        sessionId: actor.sessionId,
        entityId: "user-1",
        action: "auth.email_verified_manually",
        metadata: { reason: dto.reason, ownershipConfirmedAfterResend: true },
      }),
    });
    expect(communications.sendJournalEmail).not.toHaveBeenCalled();
  });

  it("does not rewrite an already-verified account or audit a conflicting change", async () => {
    const prior = new Date(0);
    const { service, tx } = setup();
    tx.user.findFirst.mockResolvedValueOnce({
      active: true,
      email: dto.email,
      emailVerifiedAt: prior,
    });
    await expect(
      service.manuallyVerifyEmail("user-1", dto, actor as never),
    ).resolves.toEqual({
      emailVerifiedAt: prior,
      changed: false,
    });
    expect(tx.user.updateMany).not.toHaveBeenCalled();
    tx.user.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      service.manuallyVerifyEmail("user-1", dto, actor as never),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.emailVerificationToken.updateMany).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });
});
