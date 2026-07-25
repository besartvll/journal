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
    };
    const jwt = { signAsync: jest.fn().mockResolvedValue("signed-token") };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    const service = new AuthService(
      prisma as never,
      jwt as never,
      audit as never,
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
      user: {
        findFirst: jest.fn().mockResolvedValue(user),
        update: jest.fn().mockResolvedValue(user),
      },
    };
    const service = new AuthService(
      prisma as never,
      { signAsync: jest.fn() } as never,
      { log: jest.fn().mockResolvedValue(undefined) } as never,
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
    );

    await expect(
      service.login({ email: "admin@example.org", password: "ChangeMe123!" }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("rejects switching to an unassigned workspace", async () => {
    const prisma = {
      userRole: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const service = new AuthService(
      prisma as never,
      { signAsync: jest.fn() } as never,
      { log: jest.fn() } as never,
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
      userRole: { findFirst: jest.fn().mockResolvedValue({ id: "role-2" }) },
      userSession: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      user: {
        findUniqueOrThrow: jest.fn().mockResolvedValue(multiRoleUser),
      },
    };
    const service = new AuthService(
      prisma as never,
      { signAsync: jest.fn() } as never,
      { log: jest.fn().mockResolvedValue(undefined) } as never,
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
      data: { activeRoleKey: "REVIEWER" },
    });
    expect(user.activeRoleKey).toBe("REVIEWER");
    expect(user.redirectTo).toBe("/reviewer/dashboard");
  });
});
