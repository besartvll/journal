import { PublicationIntegrationsService } from "./publication-integrations.service";
import { metadata } from "./integration-test-fixtures";
function setup() {
  const task = {
    id: "task1",
    sequence: 1,
    journalId: "j1",
    manuscriptId: "m1",
    recipientId: "",
    provider: "CROSSREF",
    environment: "test",
    fingerprint: "hash",
    idempotencyKey: "key",
    payload: metadata,
    status: "PENDING",
    attempts: 0,
    nextAttemptAt: new Date(),
    lockedUntil: null,
    lockToken: null,
    batchId: null,
    submittedAt: null,
    completedAt: null,
    remoteId: null,
    lastError: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const prisma: any = {
    integrationTask: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([task]),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn().mockResolvedValue(task),
    },
    publishedArticle: {
      findUnique: jest.fn().mockResolvedValue({
        publicationDate: new Date(),
        manuscript: { deletedAt: null },
      }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
    auditLog: { create: jest.fn() },
    user: { findFirst: jest.fn().mockResolvedValue({ id: "u1" }) },
    researchPublication: { upsert: jest.fn() },
    orcidGrant: { findUnique: jest.fn(), update: jest.fn() },
  };
  prisma.$transaction = jest.fn((f: any) => f(prisma));
  const config = {
    autoDeposit: true,
    environment: "test",
    registrant: "ILIRIAS",
    depositorName: "ILIRIAS",
    email: "office@ilirias.com",
    orcidWrite: false,
    autoSince: null,
  };
  const settings: any = {
    config: jest.fn().mockResolvedValue(config),
    credentials: jest
      .fn()
      .mockReturnValue({ login: "test-login", password: "test-secret" }),
    orcidEnvironment: jest.fn().mockReturnValue("test"),
    canWriteOrcid: jest.fn().mockReturnValue(true),
  };
  const grants: any = { decrypt: jest.fn().mockReturnValue("private-token") };
  const service = new PublicationIntegrationsService(prisma, settings, grants);
  return { task, prisma, settings, service, config };
}
describe("Integration worker observations", () => {
  it("reports observed lifecycle and failed cycles without exposing error details", async () => {
    const { service, prisma, config } = setup();
    config.autoDeposit = false;
    prisma.integrationTask.findMany.mockResolvedValue([]);
    expect(service.workerStatus().status).toBe("stopped");
    service.onModuleInit();
    try {
      expect(service.workerStatus().status).toBe("starting");
      await service.tick();
      expect(service.workerStatus().status).toBe("active");
      prisma.integrationTask.findMany.mockRejectedValue(
        new Error("private connection detail"),
      );
      await expect(service.tick()).rejects.toThrow();
      expect(service.workerStatus().status).toBe("degraded");
      expect(JSON.stringify(service.workerStatus())).not.toContain(
        "private connection detail",
      );
    } finally {
      service.onModuleDestroy();
    }
    expect(service.workerStatus().status).toBe("stopped");
  });
});
describe("Durable publication integrations", () => {
  const originalFetch = global.fetch;
  beforeEach(() => {
    global.fetch = jest.fn();
  });
  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });
  it("records a deduplicated publication request inside the supplied transaction", async () => {
    const { prisma, service } = setup();
    prisma.publishedArticle.findUnique.mockResolvedValue({
      title: "Article",
      doi: metadata.doi,
      publicUrl: metadata.url,
      publicationDate: new Date(),
      pageRange: "1-2",
      issue: null,
      manuscript: {
        deletedAt: null,
        journalId: "j1",
        journal: {
          name: metadata.journal,
          issn: metadata.issn,
          eIssn: null,
          publisher: "ILIRIAS",
          settings: [{ value: "10.1234" }],
        },
        authors: [
          {
            firstNameSnapshot: "Arta",
            lastNameSnapshot: "Krasniqi",
            orcidSnapshot: metadata.authors[0].orcid,
            author: {
              firstName: "Wrong",
              lastName: "Wrong",
              orcid: null,
              user: {
                id: "u1",
                orcid: metadata.authors[0].orcid,
                orcidVerifiedAt: new Date(),
              },
            },
          },
        ],
      },
    });
    await service.captureArticle(prisma, "m1");
    await service.captureArticle(prisma, "m1");
    const a = prisma.integrationTask.createMany.mock.calls;
    expect(a[0][0].skipDuplicates).toBe(true);
    expect(a[0][0].data[0].idempotencyKey).toBe(a[1][0].data[0].idempotencyKey);
    expect(a[0][0].data[0].payload.authors[0]).toEqual(
      expect.objectContaining({
        first: "Arta",
        last: "Krasniqi",
        verified: true,
        userId: "u1",
      }),
    );
  });
  it("includes only published issue articles", async () => {
    const { service, prisma } = setup();
    prisma.publishedArticle.findMany.mockResolvedValue([
      { manuscriptId: "m1" },
    ]);
    const capture = jest
      .spyOn(service, "captureArticle")
      .mockResolvedValue(undefined);
    await service.captureIssue(prisma, "issue1");
    expect(prisma.publishedArticle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { issueId: "issue1", publicationDate: { not: null } },
      }),
    );
    expect(capture).toHaveBeenCalledWith(prisma, "m1");
  });
  it("keeps disabled publication tasks blocked without network requests", async () => {
    const { service, settings, config, task, prisma } = setup();
    settings.config.mockResolvedValue({ ...config, autoDeposit: false });
    await (service as any).run(task, "lease");
    expect(global.fetch).not.toHaveBeenCalled();
    expect(prisma.integrationTask.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "BLOCKED" }),
      }),
    );
  });
  it("marks HTTP 200 upload as submitted, never registered", async () => {
    const { service, task, prisma } = setup();
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response("SUCCESS", { status: 200 }),
    );
    await (service as any).run(task, "lease");
    expect(prisma.integrationTask.updateMany.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        submittedAt: expect.any(Date),
        batchId: expect.stringMatching(/^jms-/),
      }),
    );
    expect(prisma.integrationTask.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "SUBMITTED" }),
      }),
    );
  });
  it("persists submission identity before a timeout and polls on retry", async () => {
    const { service, task, prisma } = setup();
    (global.fetch as jest.Mock).mockRejectedValue(new Error("timeout"));
    await (service as any).run(task, "lease");
    expect(task.submittedAt).toBeInstanceOf(Date);
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response("not processed yet"),
    );
    await (service as any).run(task, "lease2");
    expect(String((global.fetch as jest.Mock).mock.calls[1][0])).toContain(
      "submissionDownload",
    );
    expect(prisma.integrationTask.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "SUBMITTED" }),
      }),
    );
  });
  it("requires a matching final log before confirming success", async () => {
    const { service, task, prisma } = setup();
    Object.assign(task, {
      batchId: "batch",
      submittedAt: new Date(),
      status: "SUBMITTED",
    });
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response(
        `<doi_batch_diagnostic status="completed"><batch_id>batch</batch_id><record_diagnostic status="Success"><doi>${metadata.doi}</doi></record_diagnostic></doi_batch_diagnostic>`,
      ),
    );
    await (service as any).run(task, "lease");
    expect(prisma.integrationTask.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "SUCCEEDED" }),
      }),
    );
    expect(prisma.researchPublication.upsert).not.toHaveBeenCalled(); // Sandbox must not create real profile publications.
  });
  it("does not send an ORCID work without a grant", async () => {
    const { service, task, prisma, settings, config } = setup();
    Object.assign(task, { provider: "ORCID", recipientId: "u1" });
    settings.config.mockResolvedValue({ ...config, orcidWrite: true });
    prisma.orcidGrant.findUnique.mockResolvedValue(null);
    await (service as any).run(task, "lease");
    expect(global.fetch).not.toHaveBeenCalled();
    expect(prisma.integrationTask.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "BLOCKED" }),
      }),
    );
  });
  it("serializes different revisions of the same publication", async () => {
    const { service, prisma } = setup();
    prisma.integrationTask.findFirst.mockResolvedValue({ id: "older" });
    await service.tick();
    expect(prisma.$executeRaw).toHaveBeenCalled();
    expect(prisma.integrationTask.updateMany).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });
  it("retains uncertain Crossref batch identity when manually retried", async () => {
    const { service, task, prisma } = setup();
    Object.assign(task, {
      status: "FAILED",
      submittedAt: new Date(),
      batchId: "uncertain",
      remoteId: null,
    });
    await service.retry(task.id, "admin");
    expect(prisma.integrationTask.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "SUBMITTED" }),
      }),
    );
    expect(
      prisma.integrationTask.updateMany.mock.calls[0][0].data.submittedAt,
    ).toBeUndefined();
  });
  it("allows a new upload only after a confirmed failed deposit", async () => {
    const { service, task, prisma } = setup();
    Object.assign(task, {
      status: "FAILED",
      submittedAt: new Date(),
      batchId: "failed-batch",
      remoteId: "failed-batch",
    });
    await service.retry(task.id, "admin");
    expect(prisma.integrationTask.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "PENDING",
          submittedAt: null,
          batchId: null,
        }),
      }),
    );
  });
  it("creates a fresh revision when metadata returns from B to A", async () => {
    const { service, prisma } = setup();
    prisma.publishedArticle.findUnique.mockResolvedValue({
      title: "Article A",
      doi: metadata.doi,
      publicUrl: metadata.url,
      publicationDate: new Date("2026-10-15"),
      pageRange: "1-2",
      issue: null,
      manuscript: {
        deletedAt: null,
        journalId: "j1",
        journal: {
          name: metadata.journal,
          issn: metadata.issn,
          eIssn: null,
          publisher: "ILIRIAS",
          settings: [{ value: "10.1234" }],
        },
        authors: [],
      },
    });
    await service.captureArticle(prisma, "m1");
    const first = prisma.integrationTask.createMany.mock.calls[0][0].data[0];
    prisma.integrationTask.findFirst.mockResolvedValue({
      id: "revision-B",
      fingerprint: "different",
      status: "SUCCEEDED",
      idempotencyKey: "key-B",
    });
    await service.captureArticle(prisma, "m1");
    const reverted = prisma.integrationTask.createMany.mock.calls[1][0].data[0];
    expect(reverted.fingerprint).toBe(first.fingerprint);
    expect(reverted.idempotencyKey).not.toBe(first.idempotencyKey);
  });
  it("does not retry an obsolete revision over newer metadata", async () => {
    const { service, task, prisma } = setup();
    task.status = "FAILED";
    prisma.integrationTask.findFirst.mockResolvedValue({ id: "newer" });
    await expect(service.retry(task.id, "admin")).rejects.toThrow(
      "newer metadata",
    );
    expect(prisma.integrationTask.updateMany).not.toHaveBeenCalled();
  });
});
