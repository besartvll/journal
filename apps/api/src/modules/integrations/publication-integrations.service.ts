import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { IntegrationTask, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { IntegrationSettingsService } from "./integration-settings.service";
import { OrcidGrantsService } from "./orcid-grants.service";
import {
  buildDeposit,
  fingerprint,
  metadataErrors,
  parseDepositLog,
  PublicationMetadata,
} from "./integration-metadata";

const OPEN = ["PENDING", "PROCESSING", "SUBMITTED", "BLOCKED"];
const TERMINAL = ["SUCCEEDED", "WARNING", "FAILED", "SUPERSEDED"];
class Blocked extends Error {}
class RemoteFailure extends Error {}
@Injectable()
export class PublicationIntegrationsService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PublicationIntegrationsService.name);
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  private stopping = false;
  private cursor: string | undefined;
  private lastCycleCompletedAt: Date | null = null;
  private lastCycleFailed = false;
  workerStatus() {
    return {
      status:
        !this.timer || this.stopping
          ? "stopped"
          : this.lastCycleFailed
            ? "degraded"
            : !this.lastCycleCompletedAt
              ? "starting"
              : Date.now() - this.lastCycleCompletedAt.getTime() > 90000
                ? "stale"
                : "active",
      busy: this.busy,
      lastCycleCompletedAt: this.lastCycleCompletedAt?.toISOString() ?? null,
    };
  }
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: IntegrationSettingsService,
    private readonly grants: OrcidGrantsService,
  ) {}
  onModuleInit() {
    this.timer = setInterval(
      () =>
        void this.tick().catch(() =>
          this.logger.warn(
            "Integration worker could not complete a cycle; durable tasks will be retried.",
          ),
        ),
      30000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
  }

  async captureArticle(tx: Prisma.TransactionClient, manuscriptId: string) {
    const config = await this.settings.config();
    const stream = ["CROSSREF", manuscriptId, "", config.environment].join(":");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${stream}, 0))`;
    const article = await tx.publishedArticle.findUnique({
      where: { manuscriptId },
      include: {
        issue: { include: { volume: true } },
        manuscript: {
          include: {
            journal: {
              include: { settings: { where: { key: "doi.prefix" } } },
            },
            authors: {
              orderBy: { authorOrder: "asc" },
              include: {
                author: {
                  include: {
                    user: {
                      select: { id: true, orcid: true, orcidVerifiedAt: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!article || article.manuscript.deletedAt || !article.publicationDate)
      return;
    const m = article.manuscript,
      j = m.journal;
    const metadata: PublicationMetadata = {
      manuscriptId,
      journalId: m.journalId,
      title: article.title,
      abstract: m.abstract,
      doi: article.doi?.toLowerCase() ?? null,
      url: article.publicUrl,
      date: article.publicationDate.toISOString(),
      pages: article.pageRange,
      journal: j.name,
      issn: j.issn,
      eIssn: j.eIssn,
      publisher: j.publisher,
      prefix:
        typeof j.settings[0]?.value === "string" ? j.settings[0].value : null,
      volume: article.issue?.volume.number ?? null,
      issue: article.issue?.number ?? null,
      authors: m.authors.map((a) => {
        const orcid = a.orcidSnapshot?.trim() || a.author.orcid || null;
        const u = a.author.user;
        const verified = Boolean(
          orcid && u?.orcid === orcid && u.orcidVerifiedAt,
        );
        const first = a.firstNameSnapshot?.trim() || a.author.firstName || "";
        const last =
          a.lastNameSnapshot?.trim() ||
          a.author.lastName ||
          (!first ? a.author.fullName : "");
        return {
          first,
          last,
          orcid,
          verified,
          userId: verified ? u!.id : null,
        };
      }),
    };
    const hash = fingerprint(metadata);
    const latest = await tx.integrationTask.findFirst({
      where: {
        manuscriptId,
        provider: "CROSSREF",
        environment: config.environment,
      },
      orderBy: { sequence: "desc" },
    });
    // Repeated capture is a no-op, but A -> B -> A is a new metadata revision.
    const sameRevision =
      latest?.fingerprint === hash && latest.status !== "SUPERSEDED";
    const key = sameRevision
      ? latest!.idempotencyKey
      : fingerprint([
          "CROSSREF",
          config.environment,
          manuscriptId,
          hash,
          latest?.id ?? "initial",
        ]);
    if (!sameRevision)
      await tx.integrationTask.createMany({
        skipDuplicates: true,
        data: [
          {
            journalId: m.journalId,
            manuscriptId,
            provider: "CROSSREF",
            environment: config.environment,
            fingerprint: hash,
            idempotencyKey: key,
            payload: metadata as unknown as Prisma.InputJsonValue,
          },
        ],
      });
    // New metadata replaces only requests that have never been submitted or claimed.
    await tx.integrationTask.updateMany({
      where: {
        manuscriptId,
        provider: "CROSSREF",
        environment: config.environment,
        fingerprint: { not: hash },
        submittedAt: null,
        status: { in: ["PENDING", "BLOCKED"] },
      },
      data: { status: "SUPERSEDED", completedAt: new Date() },
    });
    // Enabling ORCID later must also work for metadata already confirmed by Crossref.
    if (config.orcidWrite) {
      const confirmed = await tx.integrationTask.findUnique({
        where: { idempotencyKey: key },
      });
      if (confirmed && ["SUCCEEDED", "WARNING"].includes(confirmed.status)) {
        for (const a of metadata.authors) {
          if (!a.userId || !a.verified || !a.orcid) continue;
          const orcidKey = fingerprint([
            "ORCID",
            config.environment,
            manuscriptId,
            a.userId,
            confirmed.id,
          ]);
          await tx.integrationTask.createMany({
            skipDuplicates: true,
            data: [
              {
                journalId: m.journalId,
                manuscriptId,
                provider: "ORCID",
                recipientId: a.userId,
                environment: config.environment,
                fingerprint: hash,
                idempotencyKey: orcidKey,
                payload: metadata as unknown as Prisma.InputJsonValue,
              },
            ],
          });
        }
      }
    }
  }
  async captureIssue(tx: Prisma.TransactionClient, issueId: string) {
    const articles = await tx.publishedArticle.findMany({
      where: { issueId, publicationDate: { not: null } },
      select: { manuscriptId: true },
    });
    for (const a of articles) await this.captureArticle(tx, a.manuscriptId);
  }
  async requeuePublished(journalId: string, userId: string, volumeId?: string) {
    // Explicit action includes older publications; it never publishes unapproved manuscripts.
    const articles = await this.prisma.publishedArticle.findMany({
      where: {
        publicationDate: { not: null },
        manuscript: { journalId, deletedAt: null },
        ...(volumeId ? { issue: { volumeId } } : {}),
      },
      select: { manuscriptId: true },
    });
    for (const a of articles)
      await this.prisma.$transaction((tx) =>
        this.captureArticle(tx, a.manuscriptId),
      );
    await this.prisma.auditLog.create({
      data: {
        userId,
        journalId,
        action: "integrations.published.reconcile",
        entityType: volumeId ? "Volume" : "Journal",
        entityId: volumeId ?? journalId,
        metadata: { articles: articles.length },
      },
    });
    return { articles: articles.length };
  }
  async retry(id: string, userId: string) {
    const task = await this.prisma.integrationTask.findUniqueOrThrow({
      where: { id },
    });
    if (["SUCCEEDED", "WARNING", "SUPERSEDED"].includes(task.status))
      throw new Error(
        "This task is already complete or superseded. Reconcile metadata to create an update.",
      );
    if (task.lockedUntil && task.lockedUntil > new Date())
      throw new Error("Task is currently processing.");
    const newer = await this.prisma.integrationTask.findFirst({
      where: {
        manuscriptId: task.manuscriptId,
        provider: task.provider,
        recipientId: task.recipientId,
        environment: task.environment,
        sequence: { gt: task.sequence },
        status: { not: "SUPERSEDED" },
      },
    });
    if (newer)
      throw new Error(
        "A newer metadata revision exists. Retry the newest request instead.",
      );
    // Keep submission identity if the outcome is uncertain; retry means poll, not duplicate deposit.
    const confirmedFailure =
      task.status === "FAILED" &&
      task.remoteId === task.batchId &&
      Boolean(task.batchId);
    const reset = await this.prisma.integrationTask.updateMany({
      where: {
        id,
        status: task.status,
        OR: [{ lockedUntil: null }, { lockedUntil: { lt: new Date() } }],
      },
      data: {
        status: task.submittedAt && !confirmedFailure ? "SUBMITTED" : "PENDING",
        attempts: 0,
        nextAttemptAt: new Date(),
        lastError: null,
        ...(confirmedFailure
          ? { submittedAt: null, batchId: null, remoteId: null }
          : {}),
      },
    });
    if (reset.count !== 1)
      throw new Error(
        "Task state changed. Refresh the monitor before retrying.",
      );
    await this.prisma.auditLog.create({
      data: {
        userId,
        journalId: task.journalId,
        action: "integrations.task.retry",
        entityType: "IntegrationTask",
        entityId: id,
      },
    });
    return { ok: true };
  }
  async tick() {
    if (this.busy || this.stopping) return;
    this.busy = true;
    try {
      const config = await this.settings.config();
      if (config.autoDeposit && config.autoSince) {
        // Repair missed hooks and discover changes after startup; no bulk deposit of old articles on enable.
        const rows = await this.prisma.publishedArticle.findMany({
          where: {
            publicationDate: { not: null },
            OR: [
              { publicationDate: { gte: new Date(config.autoSince) } },
              { updatedAt: { gte: new Date(config.autoSince) } },
            ],
            manuscript: { deletedAt: null },
          },
          orderBy: { id: "asc" },
          take: 25,
          ...(this.cursor ? { cursor: { id: this.cursor }, skip: 1 } : {}),
          select: { id: true, manuscriptId: true },
        });
        for (const a of rows)
          await this.prisma.$transaction((tx) =>
            this.captureArticle(tx, a.manuscriptId),
          );
        this.cursor = rows.length === 25 ? rows[rows.length - 1].id : undefined;
      }
      const tasks = await this.prisma.integrationTask.findMany({
        where: {
          status: { in: OPEN },
          nextAttemptAt: { lte: new Date() },
          OR: [{ lockedUntil: null }, { lockedUntil: { lt: new Date() } }],
        },
        orderBy: { sequence: "asc" },
        take: 20,
      });
      for (const task of tasks) {
        if (this.stopping) break;
        const lockToken = randomUUID();
        const claimed = await this.prisma.$transaction(async (tx) => {
          const stream = [
            task.provider,
            task.manuscriptId,
            task.recipientId,
            task.environment,
          ].join(":");
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${stream}, 0))`;
          const earlier = await tx.integrationTask.findFirst({
            where: {
              id: { not: task.id },
              provider: task.provider,
              manuscriptId: task.manuscriptId,
              recipientId: task.recipientId,
              environment: task.environment,
              status: { in: OPEN },
              sequence: { lt: task.sequence },
            },
          });
          if (earlier) return false;
          const c = await tx.integrationTask.updateMany({
            where: {
              id: task.id,
              status: { in: OPEN },
              OR: [{ lockedUntil: null }, { lockedUntil: { lt: new Date() } }],
            },
            data: {
              lockToken,
              lockedUntil: new Date(Date.now() + 180000),
              status: "PROCESSING",
              attempts: { increment: 1 },
            },
          });
          return c.count === 1;
        });
        if (claimed)
          await this.run({ ...task, attempts: task.attempts + 1 }, lockToken);
      }
      this.lastCycleCompletedAt = new Date();
      this.lastCycleFailed = false;
    } catch (error) {
      this.lastCycleFailed = true;
      throw error;
    } finally {
      this.busy = false;
    }
  }
  private async finish(
    task: IntegrationTask,
    token: string,
    status: string,
    error: string | null,
    extra: Prisma.IntegrationTaskUpdateManyMutationInput = {},
  ) {
    const delay =
      status === "BLOCKED"
        ? 300000
        : Math.min(3600000, 30000 * 2 ** Math.min(task.attempts, 7));
    await this.prisma.integrationTask.updateMany({
      where: { id: task.id, lockToken: token },
      data: {
        status,
        lastError: error,
        nextAttemptAt: new Date(Date.now() + delay),
        lockToken: null,
        lockedUntil: null,
        completedAt: TERMINAL.includes(status) ? new Date() : null,
        ...(status === "BLOCKED"
          ? { attempts: Math.max(0, task.attempts - 1) }
          : {}),
        ...extra,
      },
    });
  }
  private safeError(error: unknown) {
    let message =
      error instanceof Error ? error.message : "Integration failed.";
    for (const key of [
      "CROSSREF_LOGIN_PASSWORD",
      "CROSSREF_TEST_LOGIN_PASSWORD",
      "ORCID_CLIENT_SECRET",
      "ORCID_TOKEN_ENCRYPTION_KEY",
    ]) {
      const value = process.env[key];
      if (value) message = message.split(value).join("[redacted]");
    }
    return message.slice(0, 1000);
  }
  private async run(task: IntegrationTask, token: string) {
    try {
      const c = await this.settings.config();
      if (!c.autoDeposit)
        throw new Blocked("Automatic publication integrations are disabled.");
      if (c.environment !== task.environment)
        throw new Blocked(
          "Task environment differs from active integration environment.",
        );
      const current = await this.prisma.publishedArticle.findUnique({
        where: { manuscriptId: task.manuscriptId },
        include: { manuscript: { select: { deletedAt: true } } },
      });
      if (!current?.publicationDate || current.manuscript.deletedAt)
        throw new Blocked(
          "Article is no longer available for synchronization.",
        );
      if (task.provider === "CROSSREF") await this.crossref(task, token);
      else await this.orcid(task, token);
    } catch (error) {
      const status =
        error instanceof Blocked
          ? "BLOCKED"
          : error instanceof RemoteFailure || task.attempts >= 8
            ? "FAILED"
            : task.submittedAt
              ? "SUBMITTED"
              : "PENDING";
      await this.finish(task, token, status, this.safeError(error));
    }
  }
  private async crossref(task: IntegrationTask, token: string) {
    const c = await this.settings.config(),
      credentials = this.settings.credentials(task.environment);
    if (!credentials.login || !credentials.password)
      throw new Blocked(
        "Crossref credentials for this environment are missing.",
      );
    const host =
      task.environment === "production"
        ? "https://doi.crossref.org"
        : "https://test.crossref.org";
    const m = task.payload as unknown as PublicationMetadata;
    if (task.submittedAt && task.batchId) {
      const u = new URL(host + "/servlet/submissionDownload");
      u.search = new URLSearchParams({
        usr: credentials.login,
        pwd: credentials.password,
        file_name: task.batchId + ".xml",
        type: "result",
      }).toString();
      let r: Response;
      try {
        r = await fetch(u, {
          redirect: "error",
          signal: AbortSignal.timeout(20000),
        });
      } catch {
        throw new Error("Crossref submission log could not be retrieved.");
      }
      if (r.status === 401 || r.status === 403)
        throw new Blocked("Crossref rejected the configured credentials.");
      if (!r.ok)
        throw new Error(`Crossref submission log returned HTTP ${r.status}.`);
      const result = parseDepositLog(await r.text(), m.doi ?? "", task.batchId);
      if (result.status === "PENDING") {
        if (Date.now() - task.submittedAt.getTime() > 86400000)
          throw new RemoteFailure(
            "No conclusive deposit log after 24 hours. Review this batch in Crossref before retrying; no automatic resubmission was made.",
          );
        await this.finish(task, token, "SUBMITTED", result.message);
        return;
      }
      if (result.status === "SUCCEEDED" || result.status === "WARNING")
        await this.afterCrossref(task, m);
      await this.finish(
        task,
        token,
        result.status,
        result.status === "SUCCEEDED"
          ? null
          : this.safeError(new Error(result.message)),
        { remoteId: task.batchId },
      );
      return;
    }
    const errors = metadataErrors(m);
    if (errors.length) throw new Blocked(errors.join("; "));
    if (!c.email || !c.registrant || !c.depositorName)
      throw new Blocked("Crossref depositor details are incomplete.");
    const batchId = "jms-" + randomUUID(),
      submittedAt = new Date();
    const body = buildDeposit(
      m,
      batchId,
      submittedAt,
      c.depositorName,
      c.email,
      c.registrant,
    );
    const form = new FormData();
    form.set("operation", "doMDUpload");
    form.set("login_id", credentials.login);
    form.set("login_passwd", credentials.password);
    form.set(
      "fname",
      new Blob([body], { type: "application/xml" }),
      batchId + ".xml",
    );
    // Persist the submission identity BEFORE the network request. A timeout must not create another registration attempt.
    await this.prisma.integrationTask.updateMany({
      where: { id: task.id, lockToken: token },
      data: { batchId, submittedAt },
    });
    task.batchId = batchId;
    task.submittedAt = submittedAt;
    let response: Response;
    try {
      response = await fetch(host + "/servlet/deposit", {
        method: "POST",
        body: form,
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      await this.finish(
        task,
        token,
        "SUBMITTED",
        "Deposit outcome is uncertain; the worker will retrieve its log before taking further action.",
      );
      return;
    }
    if ([401, 403, 400, 429].includes(response.status)) {
      const blocked = response.status !== 429;
      await this.finish(
        task,
        token,
        blocked ? "BLOCKED" : "PENDING",
        `Crossref upload returned HTTP ${response.status}.`,
        { submittedAt: null, batchId: null },
      );
      return;
    }
    // HTTP 200 is transport acceptance, never confirmation that the DOI was registered.
    await this.finish(
      task,
      token,
      "SUBMITTED",
      response.ok
        ? null
        : `Upload returned HTTP ${response.status}; checking the submission log.`,
    );
  }
  private async afterCrossref(task: IntegrationTask, m: PublicationMetadata) {
    const c = await this.settings.config();
    for (const a of m.authors) {
      if (!a.userId || !a.verified || !a.orcid) continue;
      const u = await this.prisma.user.findFirst({
        where: {
          id: a.userId,
          active: true,
          deletedAt: null,
          orcid: a.orcid,
          orcidVerifiedAt: { not: null },
        },
        select: { id: true },
      });
      if (!u) continue;
      if (task.environment === "production" && m.doi) {
        const data = {
          title: m.title,
          journalName: m.journal,
          publisher: m.publisher,
          publicationDate: new Date(m.date!),
          publicationYear: new Date(m.date!).getUTCFullYear(),
          volume: m.volume,
          issue: m.issue,
          pages: m.pages,
          source: "CROSSREF",
          sourceRecordId: m.doi,
          verifiedByOrcid: true,
          lastSyncedAt: new Date(),
        };
        await this.prisma.researchPublication.upsert({
          where: { userId_doi: { userId: a.userId, doi: m.doi } },
          create: { userId: a.userId, doi: m.doi, ...data },
          update: data,
        });
      }
      // Capture profile work even if permission is not yet available: show a blocked task until author reconnects.
      if (!c.orcidWrite) continue;
      const key = fingerprint([
        "ORCID",
        task.environment,
        task.manuscriptId,
        a.userId,
        task.id,
      ]);
      await this.prisma.integrationTask.createMany({
        skipDuplicates: true,
        data: [
          {
            journalId: task.journalId,
            manuscriptId: task.manuscriptId,
            recipientId: a.userId,
            provider: "ORCID",
            environment: task.environment,
            fingerprint: task.fingerprint,
            idempotencyKey: key,
            payload: task.payload as Prisma.InputJsonValue,
          },
        ],
      });
    }
  }
  private async orcid(task: IntegrationTask, token: string) {
    const c = await this.settings.config();
    if (!c.orcidWrite || !this.settings.canWriteOrcid())
      throw new Blocked("ORCID Member API profile updates are disabled.");
    if (this.settings.orcidEnvironment() !== task.environment)
      throw new Blocked("ORCID and task environments differ.");
    const m = task.payload as unknown as PublicationMetadata;
    if (!m.doi)
      throw new Blocked("A registered DOI is required before updating ORCID.");
    const author = m.authors.find((a) => a.userId === task.recipientId);
    const grant = await this.prisma.orcidGrant.findUnique({
      where: { userId: task.recipientId },
      include: {
        user: {
          select: {
            active: true,
            deletedAt: true,
            orcid: true,
            orcidVerifiedAt: true,
          },
        },
      },
    });
    if (
      !author?.orcid ||
      !grant ||
      grant.revokedAt ||
      grant.orcid !== author.orcid ||
      grant.user.orcid !== grant.orcid ||
      !grant.user.orcidVerifiedAt ||
      !grant.user.active ||
      grant.user.deletedAt ||
      grant.environment !== task.environment ||
      grant.clientId !== process.env.ORCID_CLIENT_ID ||
      (grant.expiresAt && grant.expiresAt <= new Date())
    )
      throw new Blocked(
        "Author must reconnect ORCID and grant permission to add/update works.",
      );
    const accessToken = this.grants.decrypt(grant.encryptedToken);
    const base =
      task.environment === "production"
        ? "https://api.orcid.org/v3.0"
        : "https://api.sandbox.orcid.org/v3.0";
    const headers = {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    };
    // Locate an earlier version created by this client. Never overwrite another source's work.
    let remoteId = task.remoteId;
    if (!remoteId) {
      const prior = await this.prisma.integrationTask.findFirst({
        where: {
          manuscriptId: task.manuscriptId,
          recipientId: task.recipientId,
          provider: "ORCID",
          environment: task.environment,
          status: "SUCCEEDED",
          remoteId: { not: null },
          payload: { path: ["doi"], equals: m.doi },
        },
        orderBy: { sequence: "desc" },
      });
      remoteId = prior?.remoteId ?? null;
    }
    if (!remoteId) {
      const response = await fetch(`${base}/${grant.orcid}/works`, {
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(20000),
      });
      if (response.status === 401 || response.status === 403) {
        await this.revokeGrant(grant.userId);
        throw new Blocked(
          "ORCID write authorization expired or was revoked; reconnect ORCID.",
        );
      }
      if (!response.ok)
        throw new Error(`ORCID work lookup returned HTTP ${response.status}.`);
      const data = (await response.json()) as {
        group?: Array<{
          "work-summary"?: Array<{
            "put-code"?: number;
            source?: { "source-client-id"?: { path?: string } };
            "external-ids"?: {
              "external-id"?: Array<{
                "external-id-type"?: string;
                "external-id-value"?: string;
              }>;
            };
          }>;
        }>;
      };
      for (const group of data.group ?? [])
        for (const summary of group["work-summary"] ?? []) {
          if (
            summary.source?.["source-client-id"]?.path === grant.clientId &&
            summary["external-ids"]?.["external-id"]?.some(
              (v) =>
                v["external-id-type"] === "doi" &&
                v["external-id-value"]?.toLowerCase() === m.doi,
            )
          )
            remoteId = String(summary["put-code"]);
        }
    }
    const date = new Date(m.date!);
    const work = {
      ...(remoteId ? { "put-code": Number(remoteId) } : {}),
      title: { title: { value: m.title } },
      "journal-title": { value: m.journal },
      type: "journal-article",
      "publication-date": {
        year: { value: String(date.getUTCFullYear()) },
        month: { value: String(date.getUTCMonth() + 1).padStart(2, "0") },
        day: { value: String(date.getUTCDate()).padStart(2, "0") },
      },
      "external-ids": {
        "external-id": [
          {
            "external-id-type": "doi",
            "external-id-value": m.doi,
            "external-id-url": { value: `https://doi.org/${m.doi}` },
            "external-id-relationship": "self",
          },
        ],
      },
      url: { value: m.url },
    };
    const result = await fetch(
      `${base}/${grant.orcid}/work${remoteId ? `/${remoteId}` : ""}`,
      {
        method: remoteId ? "PUT" : "POST",
        headers,
        body: JSON.stringify(work),
        redirect: "error",
        signal: AbortSignal.timeout(20000),
      },
    );
    if (result.status === 401 || result.status === 403) {
      await this.revokeGrant(grant.userId);
      throw new Blocked(
        "ORCID write authorization was revoked; reconnect ORCID.",
      );
    }
    if (!result.ok)
      throw new Error(`ORCID work update returned HTTP ${result.status}.`);
    remoteId =
      remoteId ??
      result.headers.get("location")?.match(/\/work\/(\d+)$/)?.[1] ??
      null;
    if (!remoteId)
      throw new Error(
        "ORCID accepted the work but did not return a work identifier. It will be looked up before retrying.",
      );
    await this.finish(task, token, "SUCCEEDED", null, { remoteId });
  }
  private async revokeGrant(userId: string) {
    await this.prisma.orcidGrant.update({
      where: { userId },
      data: { revokedAt: new Date() },
    });
  }
}
