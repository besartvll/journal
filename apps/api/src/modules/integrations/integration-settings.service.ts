import { BadRequestException, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

export type IntegrationConfig = {
  autoDeposit: boolean;
  environment: "test" | "production";
  registrant: string;
  depositorName: string;
  email: string;
  orcidWrite: boolean;
  autoSince: string | null;
};
export const CONFIG_KEY = "integrations.publication.v1";
@Injectable()
export class IntegrationSettingsService {
  constructor(private readonly prisma: PrismaService) {}
  async config(): Promise<IntegrationConfig> {
    const row = await this.prisma.systemSetting.findUnique({
      where: { key: CONFIG_KEY },
    });
    const v = (row?.value ?? {}) as Partial<IntegrationConfig>;
    return {
      autoDeposit: v.autoDeposit === true,
      environment: v.environment === "production" ? "production" : "test",
      registrant: v.registrant ?? process.env.CROSSREF_REGISTRANT ?? "",
      depositorName:
        v.depositorName ?? process.env.CROSSREF_DEPOSITOR_NAME ?? "",
      email: v.email ?? process.env.CROSSREF_MAILTO ?? "",
      orcidWrite: v.orcidWrite === true,
      autoSince: v.autoSince ?? null,
    };
  }
  credentials(environment: string) {
    return environment === "production"
      ? {
          login: process.env.CROSSREF_LOGIN_ID?.trim(),
          password: process.env.CROSSREF_LOGIN_PASSWORD,
        }
      : {
          login: process.env.CROSSREF_TEST_LOGIN_ID?.trim(),
          password: process.env.CROSSREF_TEST_LOGIN_PASSWORD,
        };
  }
  orcidEnvironment() {
    return process.env.ORCID_ENV === "production" ? "production" : "test";
  }
  canWriteOrcid() {
    return (
      process.env.ORCID_MEMBER_API === "true" &&
      /^[a-f\d]{64}$/i.test(process.env.ORCID_TOKEN_ENCRYPTION_KEY ?? "")
    );
  }
  async save(value: Omit<IntegrationConfig, "autoSince">, userId: string) {
    const old = await this.config();
    if (
      value.autoDeposit &&
      (!value.email || !value.registrant.trim() || !value.depositorName.trim())
    )
      throw new BadRequestException(
        "Registrant, depositor name and email are required for automatic deposits.",
      );
    const creds = this.credentials(value.environment);
    if (value.autoDeposit && (!creds.login || !creds.password))
      throw new BadRequestException(
        "Crossref credentials for the selected environment must be configured on the API server.",
      );
    if (value.orcidWrite && !this.canWriteOrcid())
      throw new BadRequestException(
        "ORCID Member API and a 64-character hexadecimal token encryption key are required.",
      );
    if (value.orcidWrite && this.orcidEnvironment() !== value.environment)
      throw new BadRequestException(
        "ORCID and Crossref environments must match before enabling author profile updates.",
      );
    const config = {
      ...value,
      autoSince:
        value.environment !== old.environment
          ? value.autoDeposit
            ? new Date().toISOString()
            : null
          : (old.autoSince ??
            (value.autoDeposit ? new Date().toISOString() : null)),
    };
    return this.prisma.$transaction(async (tx) => {
      await tx.systemSetting.upsert({
        where: { key: CONFIG_KEY },
        create: { key: CONFIG_KEY, value: config, secret: false },
        update: { value: config, secret: false },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: "integrations.settings.updated",
          entityType: "SystemSetting",
          entityId: CONFIG_KEY,
          newValues: config,
        },
      });
      return config;
    });
  }
  async dashboard() {
    const config = await this.config();
    const creds = this.credentials(config.environment);
    const [journals, tasks] = await Promise.all([
      this.prisma.journal.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          name: true,
          shortName: true,
          issn: true,
          eIssn: true,
          website: true,
          settings: {
            where: {
              key: { in: ["doi.enabled", "doi.prefix", "doi.suffixPattern"] },
            },
          },
        },
        orderBy: { name: "asc" },
      }),
      this.prisma.integrationTask.findMany({
        orderBy: { sequence: "desc" },
        take: 100,
        select: {
          id: true,
          journalId: true,
          manuscriptId: true,
          provider: true,
          environment: true,
          status: true,
          attempts: true,
          lastError: true,
          batchId: true,
          remoteId: true,
          createdAt: true,
          completedAt: true,
          nextAttemptAt: true,
          payload: true,
        },
      }),
    ]);
    return {
      config,
      credentials: {
        crossrefConfigured: Boolean(creds.login && creds.password),
        orcidConfigured: Boolean(
          process.env.ORCID_CLIENT_ID &&
          process.env.ORCID_CLIENT_SECRET &&
          process.env.ORCID_REDIRECT_URI,
        ),
        orcidMemberApi: this.canWriteOrcid(),
        orcidEnvironment: this.orcidEnvironment(),
      },
      journals: journals.map((j) => ({
        ...j,
        settings: undefined,
        doiEnabled: j.settings.some(
          (s) => s.key === "doi.enabled" && s.value === true,
        ),
        prefix: j.settings.find((s) => s.key === "doi.prefix")?.value ?? "",
        suffixPattern:
          j.settings.find((s) => s.key === "doi.suffixPattern")?.value ??
          "{JOURNAL}.{VOLUME2}.{ISSUE2}.{ARTICLE3}",
      })),
      tasks: tasks.map(({ payload, ...t }) => ({
        ...t,
        title: (payload as { title?: string }).title ?? "",
        doi: (payload as { doi?: string }).doi ?? "",
      })),
    };
  }
  async saveJournal(
    journalId: string,
    input: { enabled: boolean; prefix: string; suffixPattern: string },
    userId: string,
  ) {
    await this.prisma.journal.findUniqueOrThrow({ where: { id: journalId } });
    const values: Array<[string, Prisma.InputJsonValue]> = [
      ["doi.enabled", input.enabled],
      ["doi.prefix", input.prefix.trim()],
      ["doi.suffixPattern", input.suffixPattern.trim()],
    ];
    if (
      (input.enabled || input.prefix.trim()) &&
      !/^10\.\d{4,9}$/.test(input.prefix.trim())
    )
      throw new BadRequestException("Invalid DOI prefix.");
    // Pattern generation remains owned by the existing publication placement workflow.
    if (!input.suffixPattern.trim())
      throw new BadRequestException("DOI suffix pattern is required.");
    await this.prisma.$transaction(async (tx) => {
      for (const [key, value] of values)
        await tx.journalSetting.upsert({
          where: { journalId_key: { journalId, key } },
          create: { journalId, key, value },
          update: { value },
        });
      await tx.auditLog.create({
        data: {
          userId,
          journalId,
          action: "integrations.journal.doi.updated",
          entityType: "Journal",
          entityId: journalId,
          newValues: input,
        },
      });
    });
    return { ok: true };
  }
  async checkConnections() {
    const c = await this.config();
    const targets = [
      [
        "Crossref metadata API",
        "https://api.crossref.org/works/10.1038/nphys1170",
      ],
      [
        "ORCID authorization service",
        `${this.orcidEnvironment() === "production" ? "https://orcid.org" : "https://sandbox.orcid.org"}/.well-known/openid-configuration`,
      ],
    ];
    const results = await Promise.all(
      targets.map(async ([name, url]) => {
        try {
          const r = await fetch(url, {
            redirect: "error",
            signal: AbortSignal.timeout(10000),
            headers: { Accept: "application/json" },
          });
          return {
            name,
            reachable: r.ok,
            message: `HTTP ${r.status}; connectivity only, credentials were not verified.`,
          };
        } catch {
          return {
            name,
            reachable: false,
            message: "Service did not respond within the connection timeout.",
          };
        }
      }),
    );
    return { environment: c.environment, results };
  }
}
