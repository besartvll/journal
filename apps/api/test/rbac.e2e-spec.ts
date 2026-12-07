import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { assertAuditDatabase } from "./assert-audit-database";

const password = process.env.E2E_PASSWORD ?? "ChangeMe123!";

const workspaces = [
  ["admin@example.org", "/admin/dashboard", "/api/dashboard/admin"],
  [
    "editor.in.chief@example.org",
    "/editor/dashboard",
    "/api/dashboard/editorial",
  ],
  [
    "managing.editor@example.org",
    "/editor/dashboard",
    "/api/dashboard/editorial",
  ],
  [
    "handling.editor@example.org",
    "/handling-editor/dashboard",
    "/api/dashboard/handling-editor",
  ],
  ["reviewer@example.org", "/reviewer/dashboard", "/api/dashboard/reviewer"],
  ["author@example.org", "/dashboard", "/api/dashboard/author"],
  [
    "production.editor@example.org",
    "/production/dashboard",
    "/api/dashboard/production",
  ],
  ["auditor@example.org", "/audit/dashboard", "/api/dashboard/audit"],
] as const;

describe("RBAC API integration", () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    assertAuditDatabase();
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.setGlobalPrefix("api");
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it("does not expose a secret-marked setting through the public maintenance response", async () => {
    const key = "maintenance.mode";
    const previous = await prisma.systemSetting.findUnique({ where: { key } });
    try {
      await prisma.systemSetting.upsert({
        where: { key },
        create: {
          key,
          secret: true,
          value: { enabled: true, message: "private-audit-marker" },
        },
        update: {
          secret: true,
          value: { enabled: true, message: "private-audit-marker" },
        },
      });
      const response = await request(app.getHttpServer())
        .get("/api/maintenance/status")
        .expect(200);
      expect(response.body.enabled).toBe(false);
      expect(JSON.stringify(response.body)).not.toContain(
        "private-audit-marker",
      );
    } finally {
      if (previous)
        await prisma.systemSetting.update({
          where: { key },
          data: { secret: previous.secret, value: previous.value as object },
        });
      else await prisma.systemSetting.delete({ where: { key } });
    }
  });

  it.each(workspaces)(
    "redirects %s to %s",
    async (email, expectedRoute, dashboardRoute) => {
      const response = await login(app, email);
      expect(response.body.redirectTo).toBe(expectedRoute);
      expect(response.body.user.redirectTo).toBe(expectedRoute);
      expect(response.body.accessToken).toEqual(expect.any(String));

      const dashboard = await request(app.getHttpServer())
        .get(dashboardRoute)
        .set("Authorization", `Bearer ${response.body.accessToken}`)
        .expect(200);
      expect(dashboard.body.metrics).toEqual(expect.any(Array));
      expect(dashboard.body.records).toEqual(expect.any(Array));
    },
  );

  it("rejects an Author from administrator APIs and workspace spoofing", async () => {
    const session = await login(app, "author@example.org");
    const authorization = `Bearer ${session.body.accessToken}`;

    await request(app.getHttpServer())
      .get("/api/users")
      .set("Authorization", authorization)
      .expect(403);
    await request(app.getHttpServer())
      .post("/api/auth/workspace")
      .set("Authorization", authorization)
      .send({ roleKey: "SYSTEM_ADMINISTRATOR" })
      .expect(403);
  });

  it("rejects Reviewer access to the editorial review schedule", async () => {
    const session = await login(app, "reviewer@example.org");

    await request(app.getHttpServer())
      .get("/api/review-schedule")
      .set("Authorization", `Bearer ${session.body.accessToken}`)
      .expect(403);
  });

  it("enforces Auditor read-only access on mutating APIs", async () => {
    const session = await login(app, "auditor@example.org");
    const authorization = `Bearer ${session.body.accessToken}`;

    await request(app.getHttpServer())
      .post("/api/manuscripts")
      .set("Authorization", authorization)
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .post("/api/reminders/run-due")
      .set("Authorization", authorization)
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/decisions")
      .set("Authorization", authorization)
      .expect(200);
    await request(app.getHttpServer())
      .get("/api/reports/summary")
      .set("Authorization", authorization)
      .expect(200);
  });

  it("allows System Administrators to read user and system administration data", async () => {
    const session = await login(app, "admin@example.org");
    const authorization = `Bearer ${session.body.accessToken}`;

    const users = await request(app.getHttpServer())
      .get("/api/users")
      .set("Authorization", authorization)
      .expect(200);
    expect(users.body.items.length).toBeGreaterThan(0);
    await request(app.getHttpServer())
      .get("/api/settings/system")
      .set("Authorization", authorization)
      .expect(200);
  });

  it("keeps Reviewer manuscript responses double-blind", async () => {
    const session = await login(app, "reviewer@example.org");
    const manuscript = await prisma.manuscript.findFirstOrThrow({
      where: {
        reviewerAssignments: {
          some: { reviewer: { userId: session.body.user.id }, active: true },
        },
      },
      select: { id: true },
    });

    const response = await request(app.getHttpServer())
      .get(`/api/manuscripts/${manuscript.id}`)
      .set("Authorization", `Bearer ${session.body.accessToken}`)
      .expect(200);
    expect(response.body.authors).toEqual([]);
    expect(response.body.reviewerAssignments).toEqual([]);
    expect(response.body.createdById).toBeNull();
  });

  it("keeps Production Editors inside production-stage manuscripts", async () => {
    const session = await login(app, "production.editor@example.org");
    const authorization = `Bearer ${session.body.accessToken}`;
    const underReview = await prisma.manuscript.findFirstOrThrow({
      where: { status: "UNDER_REVIEW" },
      select: { id: true },
    });

    const list = await request(app.getHttpServer())
      .get("/api/manuscripts")
      .set("Authorization", authorization)
      .expect(200);
    expect(
      list.body.items.some(
        (manuscript: { id: string }) => manuscript.id === underReview.id,
      ),
    ).toBe(false);
    await request(app.getHttpServer())
      .put(`/api/production/manuscript/${underReview.id}`)
      .set("Authorization", authorization)
      .send({ status: "COPYEDITING" })
      .expect(404);
  });

  it("persists a valid multi-role workspace selection", async () => {
    const session = await login(app, "multi.role@example.org");
    expect(session.body.redirectTo).toBe("/dashboard");

    const switched = await request(app.getHttpServer())
      .post("/api/auth/workspace")
      .set("Authorization", `Bearer ${session.body.accessToken}`)
      .send({
        roleKey: "REVIEWER",
        journalId: session.body.user.journals.find(
          (journal: { shortName: string }) => journal.shortName === "JEA",
        ).id,
      })
      .expect(200);
    expect(switched.body.activeRoleKey).toBe("REVIEWER");
    expect(switched.body.redirectTo).toBe("/reviewer/dashboard");
  });

  it("removes role access from an existing session immediately", async () => {
    const session = await login(app, "multi.role@example.org");
    const authorization = `Bearer ${session.body.accessToken}`;
    await request(app.getHttpServer())
      .post("/api/auth/workspace")
      .set("Authorization", authorization)
      .send({
        roleKey: "REVIEWER",
        journalId: session.body.user.journals.find(
          (journal: { shortName: string }) => journal.shortName === "JEA",
        ).id,
      })
      .expect(200);

    const assignment = await prisma.userRole.findFirstOrThrow({
      where: {
        user: { email: "multi.role@example.org" },
        role: { key: "REVIEWER" },
      },
      select: { id: true },
    });
    await prisma.userRole.update({
      where: { id: assignment.id },
      data: { active: false },
    });
    try {
      await request(app.getHttpServer())
        .get("/api/dashboard/reviewer")
        .set("Authorization", authorization)
        .expect(401);
      await request(app.getHttpServer())
        .get("/api/auth/me")
        .set("Authorization", authorization)
        .expect(401);
      const current = await login(app, "multi.role@example.org");
      const roles = current.body.user.roles.map(
        (role: { key: string }) => role.key,
      );
      expect(roles).toContain("AUTHOR");
      expect(roles).not.toContain("REVIEWER");
    } finally {
      await prisma.userRole.update({
        where: { id: assignment.id },
        data: { active: true },
      });
    }
  });

  it("rejects an existing session immediately after account deactivation", async () => {
    const session = await login(app, "author@example.org");
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: "author@example.org" },
      select: { id: true },
    });
    await prisma.user.update({
      where: { id: user.id },
      data: { active: false },
    });
    try {
      await request(app.getHttpServer())
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${session.body.accessToken}`)
        .expect(401);
    } finally {
      await prisma.user.update({
        where: { id: user.id },
        data: { active: true },
      });
    }
  });

  it("lets a newly registered global Author create and save a journal draft", async () => {
    const email = `rbac-author-${Date.now()}@example.org`;
    let userId: string | undefined;
    let manuscriptId: string | undefined;
    try {
      const registration = await request(app.getHttpServer())
        .post("/api/auth/register")
        .send({
          email,
          password,
          firstName: "Global",
          lastName: "Author",
          institution: "Integration Test University",
          country: "Kosovo",
          acceptTerms: true,
          acceptPrivacy: true,
        })
        .expect(201);
      expect(registration.body.verificationRequired).toBe(true);
      expect(registration.body.accessToken).toBeUndefined();
      const fixture = await prisma.user.findUniqueOrThrow({ where: { email } });
      userId = fixture.id;
      // Email verification itself is covered against Mailpit by platform-audit.spec.ts.
      await prisma.user.update({
        where: { id: userId },
        data: { emailVerifiedAt: new Date() },
      });
      const session = await login(app, email);
      const authorization = `Bearer ${session.body.accessToken}`;

      const journals = await request(app.getHttpServer())
        .get("/api/journals")
        .set("Authorization", authorization)
        .expect(200);
      const journal = journals.body.find(
        (entry: { shortName: string }) => entry.shortName === "JEA",
      );
      expect(journal.articleTypes.length).toBeGreaterThan(0);

      const created = await request(app.getHttpServer())
        .post("/api/manuscripts")
        .set("Authorization", authorization)
        .send({
          journalId: journal.id,
          articleTypeId: journal.articleTypes[0].id,
          title: "Global author integration draft",
        })
        .expect(201);
      manuscriptId = created.body.id;
      expect(created.body.status).toBe("DRAFT");
      expect(created.body.createdById).toBe(userId);

      const updated = await request(app.getHttpServer())
        .patch(`/api/manuscripts/${manuscriptId}`)
        .set("Authorization", authorization)
        .send({ title: "Updated global author integration draft" })
        .expect(200);
      expect(updated.body.title).toBe(
        "Updated global author integration draft",
      );
      await request(app.getHttpServer())
        .patch(`/api/manuscripts/${manuscriptId}`)
        .set("Authorization", authorization)
        .send({
          files: [
            {
              originalFilename: "metadata-only.pdf",
              mimeType: "application/pdf",
              sizeBytes: 100,
              category: "ANONYMOUS_MANUSCRIPT",
            },
          ],
        })
        .expect(400);
    } finally {
      if (manuscriptId) {
        await prisma.manuscript.update({
          where: { id: manuscriptId },
          data: { currentVersionId: null, correspondingAuthorId: null },
        });
        await prisma.manuscriptStatusHistory.deleteMany({
          where: { manuscriptId },
        });
        await prisma.manuscriptAuthor.deleteMany({ where: { manuscriptId } });
        await prisma.manuscriptVersion.deleteMany({ where: { manuscriptId } });
        await prisma.auditLog.deleteMany({
          where: { entityId: manuscriptId },
        });
        await prisma.manuscript.delete({ where: { id: manuscriptId } });
      }
      if (userId) {
        await prisma.auditLog.deleteMany({ where: { userId } });
        await prisma.userSession.deleteMany({ where: { userId } });
        await prisma.userRole.deleteMany({ where: { userId } });
        await prisma.author.deleteMany({ where: { userId } });
        await prisma.user.delete({ where: { id: userId } });
      }
    }
  });

  it("prevents a journal-scoped Auditor from reading another journal's audit log", async () => {
    const seedAuditor = await prisma.user.findUniqueOrThrow({
      where: { email: "auditor@example.org" },
      select: { passwordHash: true },
    });
    const role = await prisma.role.findUniqueOrThrow({
      where: { key: "READ_ONLY_AUDITOR" },
    });
    const journal = await prisma.journal.findFirstOrThrow();
    const suffix = Date.now();
    const auditor = await prisma.user.create({
      data: {
        email: `scoped-auditor-${suffix}@example.org`,
        passwordHash: seedAuditor.passwordHash,
        firstName: "Scoped",
        lastName: "Auditor",
        fullName: "Scoped Auditor",
        emailVerifiedAt: new Date(),
        roles: {
          create: {
            roleId: role.id,
            journalId: journal.id,
            active: true,
            primary: true,
          },
        },
      },
    });
    const otherJournal = await prisma.journal.create({
      data: {
        name: `Isolation Journal ${suffix}`,
        shortName: `ISO${String(suffix).slice(-5)}`,
        contactEmail: "isolation@example.org",
      },
    });
    const ownAudit = await prisma.auditLog.create({
      data: {
        userId: auditor.id,
        action: "audit.scope.own",
        entityType: "Journal",
        entityId: journal.id,
        journalId: journal.id,
      },
    });
    const foreignAudit = await prisma.auditLog.create({
      data: {
        userId: auditor.id,
        action: "audit.scope.foreign",
        entityType: "Journal",
        entityId: otherJournal.id,
        journalId: otherJournal.id,
      },
    });
    try {
      const session = await login(app, auditor.email);
      const response = await request(app.getHttpServer())
        .get("/api/audit-logs?page=1&pageSize=100")
        .set("Authorization", `Bearer ${session.body.accessToken}`)
        .expect(200);
      const ids = response.body.items.map((item: { id: string }) => item.id);
      expect(ids).toContain(ownAudit.id);
      expect(ids).not.toContain(foreignAudit.id);
    } finally {
      await prisma.auditLog.deleteMany({
        where: { userId: auditor.id },
      });
      await prisma.user.delete({ where: { id: auditor.id } });
      await prisma.journal.delete({ where: { id: otherJournal.id } });
    }
  });
});

function login(app: INestApplication, email: string) {
  return request(app.getHttpServer())
    .post("/api/auth/login")
    .send({ email, password })
    .expect(201);
}
