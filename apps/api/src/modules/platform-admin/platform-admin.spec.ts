import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { APP_GUARD, Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { getQueueToken } from "@nestjs/bullmq";
import request from "supertest";
import { ROLE_KEYS } from "@jms/shared";
import { RbacGuard } from "../../common/rbac.guard";
import { PrismaService } from "../../prisma/prisma.service";
import {
  MaintenanceGuard,
  SystemAdministratorGuard,
} from "./platform-admin.guards";
import {
  MaintenanceController,
  MaintenanceStatusController,
} from "./maintenance.controller";
import { SecurityController } from "./security.controller";
import { PlatformPolicyService } from "./platform-policy.service";
import { bounded, PlatformHealthService } from "./platform-health.service";
import { PublicationRetryController } from "./publication-retry.controller";

const actor = "11111111-1111-4111-8111-111111111111";
const sid = "22222222-2222-4222-8222-222222222222";
describe("Platform administration HTTP authorization and validation", () => {
  let app: INestApplication;
  let activeRole: string;
  let revoked: boolean;
  const saved = new Map<string, unknown>();
  const audit = jest.fn();
  const prisma = {
    journal: { findFirst: jest.fn().mockResolvedValue({ id: "journal" }) },
    systemSetting: {
      findUnique: jest.fn(async ({ where }) =>
        saved.has(where.key)
          ? { value: saved.get(where.key), secret: false }
          : null,
      ),
      upsert: jest.fn(async ({ where, create }) => {
        saved.set(where.key, create.value);
        return create;
      }),
    },
    userSession: {
      findUnique: jest.fn(async () => ({
        id: sid,
        userId: actor,
        activeRoleKey: activeRole,
        activeJournalId:
          activeRole === "SYSTEM_ADMINISTRATOR" ? null : "journal",
        revokedAt: revoked ? new Date() : null,
        expiresAt: new Date(Date.now() + 60000),
        user: {
          id: actor,
          email: "audit@example.org",
          active: true,
          roles: [
            {
              journalId: ["SYSTEM_ADMINISTRATOR", "REGISTERED_USER"].includes(
                activeRole,
              )
                ? null
                : "journal",
              primary: true,
              role: { key: activeRole, permissions: [] },
            },
          ],
        },
      })),
      updateMany: jest.fn(async () => {
        revoked = true;
        return { count: 1 };
      }),
    },
    auditLog: { create: audit },
    $transaction: jest.fn(async (callback): Promise<unknown> =>
      callback(prisma),
    ),
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [
        SecurityController,
        MaintenanceController,
        MaintenanceStatusController,
        PublicationRetryController,
      ],
      providers: [
        Reflector,
        PlatformPolicyService,
        SystemAdministratorGuard,
        { provide: getQueueToken("issue-publication"), useValue: {} },
        {
          provide: PlatformHealthService,
          useValue: {
            collect: jest
              .fn()
              .mockResolvedValue({ checkedAt: new Date().toISOString() }),
          },
        },
        { provide: PrismaService, useValue: prisma },
        {
          provide: JwtService,
          useValue: {
            verifyAsync: jest
              .fn()
              .mockResolvedValue({ sub: actor, sessionId: sid }),
          },
        },
        { provide: APP_GUARD, useClass: RbacGuard },
        { provide: APP_GUARD, useClass: MaintenanceGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });
  beforeEach(() => {
    activeRole = ROLE_KEYS.systemAdministrator;
    revoked = false;
    saved.clear();
    audit.mockClear();
  });
  afterAll(() => app.close());
  const get = (path: string) =>
    request(app.getHttpServer())
      .get(`/api${path}`)
      .set("Authorization", "Bearer test");

  it.each(
    Object.values(ROLE_KEYS).filter(
      (role) => role !== ROLE_KEYS.systemAdministrator,
    ),
  )("denies %s on security and maintenance APIs", async (role) => {
    activeRole = role;
    for (const path of [
      "/security",
      "/security/sessions",
      "/security/locked-accounts",
      "/security/history",
      "/maintenance",
      "/maintenance/services",
      "/maintenance/publication-jobs",
    ]) {
      await get(`/settings/system${path}`).expect(403);
    }
    await request(app.getHttpServer())
      .put("/api/settings/system/maintenance")
      .set("Authorization", "Bearer test")
      .send({ enabled: true, message: "Test", confirm: true })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/settings/system/security/sessions/${sid}/revoke`)
      .set("Authorization", "Bearer test")
      .send({ confirm: true })
      .expect(403);
    for (const path of [
      `/security/users/${actor}/unlock`,
      `/security/users/${actor}/revoke-sessions`,
      `/maintenance/publication-jobs/issue-publication-${sid}/retry`,
    ]) {
      await request(app.getHttpServer())
        .post(`/api/settings/system${path}`)
        .set("Authorization", "Bearer test")
        .send({ confirm: true })
        .expect(403);
    }
    await request(app.getHttpServer())
      .put("/api/settings/system/security/login-policy")
      .set("Authorization", "Bearer test")
      .send({ maxAttempts: 3, lockMinutes: 1 })
      .expect(403);
  });
  it("requires authentication", () =>
    request(app.getHttpServer())
      .get("/api/settings/system/security")
      .expect(401));
  it("validates, persists and audits login policy", async () => {
    await request(app.getHttpServer())
      .put("/api/settings/system/security/login-policy")
      .set("Authorization", "Bearer test")
      .send({ maxAttempts: 2, lockMinutes: 0 })
      .expect(400);
    await request(app.getHttpServer())
      .put("/api/settings/system/security/login-policy")
      .set("Authorization", "Bearer test")
      .send({ maxAttempts: 3, lockMinutes: 2 })
      .expect(200);
    const result = await get("/settings/system/security").expect(200);
    expect(result.body.loginPolicy).toEqual({ maxAttempts: 3, lockMinutes: 2 });
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "security.login_policy_updated",
        }),
      }),
    );
    expect(JSON.stringify(result.body)).not.toMatch(/pepper|secret|tokenHash/i);
  });
  it("requires confirmation and invalidates an already issued access token", async () => {
    await request(app.getHttpServer())
      .post(`/api/settings/system/security/sessions/${sid}/revoke`)
      .set("Authorization", "Bearer test")
      .send({ confirm: false })
      .expect(400);
    await get("/settings/system/security").expect(200);
    await request(app.getHttpServer())
      .post(`/api/settings/system/security/sessions/${sid}/revoke`)
      .set("Authorization", "Bearer test")
      .send({ confirm: true })
      .expect(201);
    await get("/settings/system/security").expect(401);
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "security.session_revoked" }),
      }),
    );
  });
  it("rejects invalid history filters and pagination", async () => {
    await get("/settings/system/security/history?page=0").expect(400);
    await get("/settings/system/security/history?action=secret").expect(400);
    await get("/settings/system/security/sessions?userId=not-a-uuid").expect(
      400,
    );
  });
  it("confirms and audits maintenance changes while keeping admin recovery available", async () => {
    await request(app.getHttpServer())
      .put("/api/settings/system/maintenance")
      .set("Authorization", "Bearer test")
      .send({ enabled: true, message: "Isolated test", confirm: false })
      .expect(400);
    await request(app.getHttpServer())
      .put("/api/settings/system/maintenance")
      .set("Authorization", "Bearer test")
      .send({ enabled: true, message: "Isolated test", confirm: true })
      .expect(200);
    const result = await request(app.getHttpServer())
      .get("/api/maintenance/status")
      .expect(200);
    expect(result.body).toEqual({ enabled: true, message: "Isolated test" });
    await get("/settings/system/maintenance").expect(200);
    activeRole = ROLE_KEYS.author;
    await get("/settings/system/security").expect(503);
    activeRole = ROLE_KEYS.systemAdministrator;
    await request(app.getHttpServer())
      .put("/api/settings/system/maintenance")
      .set("Authorization", "Bearer test")
      .send({ enabled: false, message: "Available", confirm: true })
      .expect(200);
    activeRole = ROLE_KEYS.author;
    await get("/settings/system/security").expect(403);
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "maintenance.updated" }),
      }),
    );
  });
});

describe("Maintenance boundaries", () => {
  function context(url: string, method = "GET", role = "AUTHOR") {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          originalUrl: url,
          method,
          user: { activeRoleKey: role },
        }),
      }),
    } as never;
  }
  it("does not allow path-prefix or method bypasses", async () => {
    const guard = new MaintenanceGuard({
      maintenance: async () => ({ enabled: true, message: "Test" }),
    } as never);
    await expect(
      guard.canActivate(context("/api/auth/login/other", "POST")),
    ).rejects.toMatchObject({ status: 503 });
    await expect(
      guard.canActivate(context("/api/maintenance/status", "PUT")),
    ).rejects.toMatchObject({ status: 503 });
    await expect(
      guard.canActivate(context("/api/auth/workspace", "POST")),
    ).resolves.toBe(true);
  });
  it("fails closed when availability cannot be determined", async () => {
    const guard = new MaintenanceGuard({
      maintenance: async () => {
        throw new Error("postgres://secret");
      },
    } as never);
    await expect(
      guard.canActivate(context("/api/manuscripts")),
    ).rejects.toMatchObject({
      message: "Platform availability could not be checked",
    });
  });
});

describe("Service probes", () => {
  it("bounds slow operations", async () => {
    await expect(bounded(new Promise(() => {}), 5)).rejects.toThrow(
      "Check timed out",
    );
  });
  it("checks Redis with a real command and sanitizes unreachable services", async () => {
    const queue = {
      name: "email",
      client: Promise.resolve({
        info: jest.fn().mockResolvedValue("redis_version:7"),
      }),
      getJobCounts: jest
        .fn()
        .mockResolvedValue({ waiting: 1, active: 0, failed: 2 }),
      getWorkers: jest.fn().mockResolvedValue([{ id: "worker" }]),
    };
    const health = new PlatformHealthService(
      {
        $queryRaw: jest.fn().mockRejectedValue(new Error("postgres://secret")),
      } as never,
      {
        checkBucketAccess: jest.fn().mockResolvedValue("unavailable"),
      } as never,
      queue as never,
      queue as never,
      queue as never,
      queue as never,
    );
    const result = await health.collect();
    expect(result.postgres.status).toBe("unavailable");
    expect(result.redis.status).toBe("healthy");
    expect(result.minio.status).toBe("unavailable");
    expect(result.queues[0].counts?.failed).toBe(2);
    expect(result.backup.status).toBe("unverified");
    expect(JSON.stringify(result)).not.toContain("postgres://secret");
  });
});

describe("Login failure policy", () => {
  it("locks at the configured threshold and restarts the counter after expiry", async () => {
    const user = { failedLoginCount: 1, lockedUntil: null as Date | null };
    const events: string[] = [];
    const prisma = {
      systemSetting: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ value: { maxAttempts: 3, lockMinutes: 2 } }),
      },
      $queryRaw: jest.fn(),
      user: {
        findUniqueOrThrow: jest.fn(async () => user),
        update: jest.fn(async ({ data }) => Object.assign(user, data)),
      },
      auditLog: {
        create: jest.fn(async ({ data }) => events.push(data.action)),
      },
      $transaction: jest.fn(async (callback): Promise<unknown> =>
        callback(prisma),
      ),
    };
    const policy = new PlatformPolicyService(prisma as never);
    await policy.failedLogin(actor);
    expect(user.failedLoginCount).toBe(2);
    expect(user.lockedUntil).toBeNull();
    await policy.failedLogin(actor);
    expect(user.failedLoginCount).toBe(3);
    expect(user.lockedUntil!.getTime()).toBeGreaterThan(Date.now() + 110000);
    await policy.failedLogin(actor);
    expect(user.failedLoginCount).toBe(3);
    expect(
      events.filter((event) => event === "auth.account_locked"),
    ).toHaveLength(1);
    user.lockedUntil = new Date(Date.now() - 1);
    await policy.failedLogin(actor);
    expect(user.failedLoginCount).toBe(1);
    expect(user.lockedUntil).toBeNull();
  });
});
