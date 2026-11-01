import {
  ForbiddenException,
  UnauthorizedException,
  ServiceUnavailableException,
} from "@nestjs/common";
import * as argon2 from "argon2";
import { AuthService } from "./auth.service";

const role = {
  journalId: "11111111-1111-4111-8111-111111111111",
  active: true,
  primary: true,
  role: {
    key: "SYSTEM_ADMINISTRATOR",
    name: "System Administrator",
    active: true,
    permissions: [{ permission: { key: "users.view" } }],
  },
};

function seededUser(passwordHash: string) {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    email: "admin@example.org",
    firstName: "System",
    lastName: "Administrator",
    fullName: "System Administrator",
    active: true,
    deletedAt: null,
    emailVerifiedAt: new Date(),
    lockedUntil: null,
    failedLoginCount: 0,
    passwordHash,
    roles: [role],
  };
}

describe("AuthService login", () => {
  beforeEach(() => {
    process.env.JWT_ACCESS_SECRET =
      "test-access-secret-must-be-at-least-32-characters";
    process.env.JWT_REFRESH_SECRET =
      "test-refresh-secret-must-be-at-least-32-characters";
    process.env.JWT_ACCESS_EXPIRES_IN = "15m";
    process.env.JWT_REFRESH_EXPIRES_IN = "7d";
    process.env.PASSWORD_PEPPER = "test-password-pepper-at-least-16-chars";
  });

  it("accepts the seeded administrator password and never stores plaintext", async () => {
    const hash = await argon2.hash(
      `ChangeMe123!${process.env.PASSWORD_PEPPER}`,
    );
    expect(hash).not.toBe("ChangeMe123!");

    const user = seededUser(hash);
    const prisma = {
      user: {
        findFirst: jest.fn().mockResolvedValue(user),
        findUniqueOrThrow: jest.fn().mockResolvedValue(user),
        update: jest.fn().mockResolvedValue(user),
      },
      userSession: { create: jest.fn().mockResolvedValue({}) },
      journal: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: role.journalId,
            name: "Test Journal",
            shortName: "TEST",
          },
        ]),
      },
    };
    const jwt = { signAsync: jest.fn().mockResolvedValue("signed-token") };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    const service = new AuthService(
      prisma as never,
      jwt as never,
      audit as never,
      { logSystemEmail: jest.fn() } as never,
    );

    const session = await service.login({
      email: "ADMIN@example.org",
      password: "ChangeMe123!",
      rememberMe: true,
    });

    expect(session.user.email).toBe("admin@example.org");
    expect(session.redirectTo).toBe("/admin/dashboard");
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: { equals: "admin@example.org", mode: "insensitive" } },
      }),
    );
    expect(prisma.userSession.create.mock.calls[0][0].data.id).toMatch(
      /^[0-9a-f-]{36}$/,
    );
  });

  it("rejects the wrong password", async () => {
    const hash = await argon2.hash(
      `ChangeMe123!${process.env.PASSWORD_PEPPER}`,
    );
    const user = seededUser(hash);
    const prisma = {
      systemSetting: { findUnique: jest.fn().mockResolvedValue(null) },
      $queryRaw: jest.fn(),
      auditLog: { create: jest.fn() },
      $transaction: jest.fn(async (callback): Promise<unknown> =>
        callback(prisma),
      ),
      user: {
        findFirst: jest.fn().mockResolvedValue(user),
        findUniqueOrThrow: jest.fn().mockResolvedValue(user),
        update: jest.fn().mockResolvedValue(user),
      },
    };
    const service = new AuthService(
      prisma as never,
      { signAsync: jest.fn() } as never,
      { log: jest.fn().mockResolvedValue(undefined) } as never,
      { logSystemEmail: jest.fn() } as never,
    );

    await expect(
      service.login({ email: "admin@example.org", password: "wrong" }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("maps database connection failures to 503", async () => {
    const prisma = {
      user: {
        findFirst: jest.fn().mockRejectedValue({ code: "P1001" }),
      },
    };
    const service = new AuthService(
      prisma as never,
      { signAsync: jest.fn() } as never,
      { log: jest.fn() } as never,
      { logSystemEmail: jest.fn() } as never,
    );

    await expect(
      service.login({ email: "admin@example.org", password: "ChangeMe123!" }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("rejects switching to an unassigned workspace", async () => {
    const prisma = {
      journal: {
        findFirst: jest.fn().mockResolvedValue({ id: "journal-1" }),
      },
      userRole: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const service = new AuthService(
      prisma as never,
      { signAsync: jest.fn() } as never,
      { log: jest.fn() } as never,
      { logSystemEmail: jest.fn() } as never,
    );

    await expect(
      service.switchWorkspace(
        {
          sub: "user-1",
          email: "author@example.org",
          sessionId: "session-1",
          permissions: ["manuscripts.view_own"],
          roleKeys: ["AUTHOR"],
          activeRoleKey: "AUTHOR",
          journalIds: ["journal-1"],
        },
        "SYSTEM_ADMINISTRATOR",
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("persists a validated multi-role workspace switch", async () => {
    const multiRoleUser = {
      ...seededUser("hash"),
      roles: [
        {
          ...role,
          primary: true,
          role: {
            ...role.role,
            key: "AUTHOR",
            name: "Author",
            permissions: [{ permission: { key: "manuscripts.view_own" } }],
          },
        },
        {
          ...role,
          primary: false,
          role: {
            ...role.role,
            key: "REVIEWER",
            name: "Reviewer",
            permissions: [{ permission: { key: "reviews.submit" } }],
          },
        },
      ],
    };
    const prisma = {
      journal: {
        findFirst: jest.fn().mockResolvedValue({ id: role.journalId }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: role.journalId,
            name: "Test Journal",
            shortName: "TEST",
          },
        ]),
      },
      userRole: { findFirst: jest.fn().mockResolvedValue({ id: "role-2" }) },
      userSession: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      user: {
        findUniqueOrThrow: jest.fn().mockResolvedValue(multiRoleUser),
        update: jest.fn().mockResolvedValue(multiRoleUser),
      },
    };
    const service = new AuthService(
      prisma as never,
      { signAsync: jest.fn() } as never,
      { log: jest.fn().mockResolvedValue(undefined) } as never,
      { logSystemEmail: jest.fn() } as never,
    );

    const user = await service.switchWorkspace(
      {
        sub: multiRoleUser.id,
        email: multiRoleUser.email,
        sessionId: "session-1",
        permissions: ["manuscripts.view_own", "reviews.submit"],
        roleKeys: ["AUTHOR", "REVIEWER"],
        activeRoleKey: "AUTHOR",
        journalIds: [role.journalId],
      },
      "REVIEWER",
    );

    expect(prisma.userSession.updateMany).toHaveBeenCalledWith({
      where: {
        id: "session-1",
        userId: multiRoleUser.id,
        revokedAt: null,
        expiresAt: { gt: expect.any(Date) },
      },
      data: {
        activeRoleKey: "REVIEWER",
        activeJournalId: role.journalId,
      },
    });
    expect(user.activeRoleKey).toBe("REVIEWER");
    expect(user.redirectTo).toBe("/reviewer/dashboard");
  });

  it("issues a hashed, short-lived reset token through the email queue", async () => {
    const user = seededUser("hash");
    const tx = {
      passwordResetToken: {
        updateMany: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: "reset-1" }),
      },
    };
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(user) },
      $transaction: jest.fn((callback) => callback(tx)),
    };
    const communications = {
      sendJournalEmail: jest.fn().mockResolvedValue(undefined),
    };
    const service = new AuthService(
      prisma as never,
      {} as never,
      { log: jest.fn() } as never,
      communications as never,
    );

    await service.forgotPassword(user.email);

    const stored = tx.passwordResetToken.create.mock.calls[0][0].data;
    expect(stored.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(communications.sendJournalEmail).toHaveBeenCalledTimes(1);
    expect(communications.sendJournalEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: user.email,
        type: "PASSWORD_RESET",
        idempotencyKey: "password-reset:reset-1",
        action: expect.objectContaining({
          url: expect.stringContaining("/reset-password?token="),
        }),
      }),
    );
    const message = communications.sendJournalEmail.mock.calls[0][0];
    const url = new URL(message.action.url);
    const rawToken = url.searchParams.get("token");
    expect(rawToken).toMatch(/^[a-f0-9]{64}$/);
    expect(rawToken).not.toBe(stored.tokenHash);
    expect(message.action.url).not.toContain(stored.tokenHash);
  });

  it.each([
    ["normal access token", null],
    [
      "wrong-purpose token",
      {
        id: "reset-1",
        userId: "user-1",
        purpose: "EMAIL_VERIFICATION",
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      },
    ],
    [
      "expired token",
      {
        id: "reset-1",
        userId: "user-1",
        purpose: "PASSWORD_RESET",
        usedAt: null,
        expiresAt: new Date(Date.now() - 60_000),
      },
    ],
    [
      "used token",
      {
        id: "reset-1",
        userId: "user-1",
        purpose: "PASSWORD_RESET",
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      },
    ],
  ])("rejects a %s reset credential", async (_label, token) => {
    const tx = {
      passwordResetToken: { findUnique: jest.fn().mockResolvedValue(token) },
    };
    const service = new AuthService(
      { $transaction: jest.fn((callback) => callback(tx)) } as never,
      {} as never,
      { log: jest.fn() } as never,
      { logSystemEmail: jest.fn() } as never,
    );

    await expect(
      service.resetPassword({
        token: "not-a-reset-token",
        password: "NewPass1234!",
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("claims a reset token once and revokes every active session", async () => {
    const token = {
      id: "reset-1",
      userId: "user-1",
      purpose: "PASSWORD_RESET",
      usedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    };
    const tx = {
      passwordResetToken: {
        findUnique: jest.fn().mockResolvedValue(token),
        updateMany: jest
          .fn()
          .mockResolvedValueOnce({ count: 1 })
          .mockResolvedValueOnce({ count: 0 }),
      },
      user: { update: jest.fn() },
      userSession: { updateMany: jest.fn() },
    };
    const communications = {
      sendJournalEmail: jest.fn().mockResolvedValue(undefined),
    };
    const service = new AuthService(
      {
        $transaction: jest.fn((callback) => callback(tx)),
        user: {
          findUnique: jest.fn().mockResolvedValue({
            email: "owner@example.org",
            fullName: "Account Owner",
          }),
        },
      } as never,
      {} as never,
      { log: jest.fn() } as never,
      communications as never,
    );
    const dto = { token: "single-use-token", password: "NewPass1234!" };

    await expect(service.resetPassword(dto)).resolves.toEqual({ ok: true });
    await expect(service.resetPassword(dto)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(tx.userSession.updateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(communications.sendJournalEmail).toHaveBeenCalledTimes(1);
    expect(communications.sendJournalEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "ACCOUNT_SECURITY",
        toEmail: "owner@example.org",
        title: "Your password has been reset",
      }),
    );
    const message = communications.sendJournalEmail.mock.calls[0][0];
    expect(JSON.stringify(message)).not.toContain(dto.token);
    expect(JSON.stringify(message)).not.toContain(dto.password);
  });
});
