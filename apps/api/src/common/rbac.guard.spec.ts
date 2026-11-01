import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { RbacGuard } from "./rbac.guard";

const request = {
  headers: { authorization: "Bearer access-token" },
  user: undefined as unknown,
};

function context() {
  return {
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
    switchToHttp: () => ({ getRequest: () => request }),
  } as never;
}

function session(overrides: Record<string, unknown> = {}) {
  return {
    id: "session-1",
    userId: "user-1",
    activeRoleKey: "AUTHOR",
    activeJournalId: "journal-1",
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    user: {
      id: "user-1",
      email: "multi@example.org",
      active: true,
      deletedAt: null,
      roles: [
        {
          journalId: "journal-1",
          active: true,
          primary: true,
          role: {
            key: "AUTHOR",
            active: true,
            permissions: [{ permission: { key: "manuscripts.view_own" } }],
          },
        },
        {
          journalId: "journal-1",
          active: true,
          primary: false,
          role: {
            key: "REVIEWER",
            active: true,
            permissions: [{ permission: { key: "reviews.submit" } }],
          },
        },
      ],
    },
    ...overrides,
  };
}

describe("RbacGuard", () => {
  beforeEach(() => {
    request.user = undefined;
  });

  it("calculates effective permissions from only the active role", async () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(["manuscripts.view_own"]),
    };
    const guard = new RbacGuard(
      reflector as never,
      {
        verifyAsync: jest
          .fn()
          .mockResolvedValue({ sub: "user-1", sessionId: "session-1" }),
      } as never,
      {
        userSession: { findUnique: jest.fn().mockResolvedValue(session()) },
        journal: {
          findFirst: jest.fn().mockResolvedValue({ id: "journal-1" }),
        },
      } as never,
    );

    await expect(guard.canActivate(context())).resolves.toBe(true);
    expect((request.user as { permissions: string[] }).permissions).toEqual([
      "manuscripts.view_own",
    ]);
  });

  it("denies permissions held only by a non-active assigned role", async () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(["reviews.submit"]),
    };
    const guard = new RbacGuard(
      reflector as never,
      {
        verifyAsync: jest
          .fn()
          .mockResolvedValue({ sub: "user-1", sessionId: "session-1" }),
      } as never,
      {
        userSession: { findUnique: jest.fn().mockResolvedValue(session()) },
        journal: {
          findFirst: jest.fn().mockResolvedValue({ id: "journal-1" }),
        },
      } as never,
    );

    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it("removes access immediately when a role assignment disappears", async () => {
    const current = session();
    current.user.roles = current.user.roles.slice(0, 1);
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(["reviews.submit"]),
    };
    const guard = new RbacGuard(
      reflector as never,
      {
        verifyAsync: jest
          .fn()
          .mockResolvedValue({ sub: "user-1", sessionId: "session-1" }),
      } as never,
      {
        userSession: { findUnique: jest.fn().mockResolvedValue(current) },
        journal: {
          findFirst: jest.fn().mockResolvedValue({ id: "journal-1" }),
        },
      } as never,
    );

    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it("rejects revoked sessions and deactivated accounts", async () => {
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) };
    const guard = new RbacGuard(
      reflector as never,
      {
        verifyAsync: jest
          .fn()
          .mockResolvedValue({ sub: "user-1", sessionId: "session-1" }),
      } as never,
      {
        userSession: {
          findUnique: jest
            .fn()
            .mockResolvedValue(session({ revokedAt: new Date() })),
        },
      } as never,
    );

    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it("rejects legacy global reviewer sessions", async () => {
    const current = session({
      activeRoleKey: "REVIEWER",
      activeJournalId: null,
    });
    current.user.roles = [
      { ...current.user.roles[1], journalId: null as unknown as string },
    ];
    const guard = new RbacGuard(
      { getAllAndOverride: jest.fn().mockReturnValue(false) } as never,
      {
        verifyAsync: jest
          .fn()
          .mockResolvedValue({ sub: "user-1", sessionId: "session-1" }),
      } as never,
      {
        userSession: { findUnique: jest.fn().mockResolvedValue(current) },
      } as never,
    );
    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
