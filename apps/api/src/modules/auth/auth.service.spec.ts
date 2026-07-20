import {
  UnauthorizedException,
  ServiceUnavailableException,
} from "@nestjs/common";
import * as argon2 from "argon2";
import { AuthService } from "./auth.service";

const role = {
  journalId: "11111111-1111-4111-8111-111111111111",
  role: {
    name: "System Administrator",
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
});
