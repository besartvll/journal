import { IntegrationSettingsService } from "./integration-settings.service";
describe("Integration configuration", () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
  });
  function setup(value: any = {}) {
    const tx: any = {
      systemSetting: { upsert: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    const prisma: any = {
      systemSetting: { findUnique: jest.fn().mockResolvedValue({ value }) },
      $transaction: jest.fn((fn: any) => fn(tx)),
      journal: { findMany: jest.fn().mockResolvedValue([]) },
      integrationTask: { findMany: jest.fn().mockResolvedValue([]) },
    };
    return { prisma, tx, settings: new IntegrationSettingsService(prisma) };
  }
  it("defaults to disabled sandbox operation", async () => {
    const { settings } = setup();
    expect(await settings.config()).toEqual(
      expect.objectContaining({
        autoDeposit: false,
        environment: "test",
        orcidWrite: false,
      }),
    );
  });
  it("does not return credential values to administrators", async () => {
    process.env.CROSSREF_TEST_LOGIN_ID = "private-id";
    process.env.CROSSREF_TEST_LOGIN_PASSWORD = "secret-password";
    const { settings } = setup();
    const d = await settings.dashboard();
    expect(d.credentials.crossrefConfigured).toBe(true);
    expect(JSON.stringify(d)).not.toMatch(/private-id|secret-password/);
  });
  it("requires environment-specific credentials before enabling deposits", async () => {
    delete process.env.CROSSREF_TEST_LOGIN_ID;
    delete process.env.CROSSREF_TEST_LOGIN_PASSWORD;
    const { settings } = setup();
    await expect(
      settings.save(
        {
          autoDeposit: true,
          environment: "test",
          registrant: "ILIRIAS",
          depositorName: "ILIRIAS",
          email: "a@ilirias.com",
          orcidWrite: false,
        },
        "admin",
      ),
    ).rejects.toThrow("credentials");
  });
  it("requires Member API and encryption before requesting author write scopes", async () => {
    delete process.env.ORCID_MEMBER_API;
    const { settings } = setup();
    await expect(
      settings.save(
        {
          autoDeposit: false,
          environment: "test",
          registrant: "ILIRIAS",
          depositorName: "ILIRIAS",
          email: "a@ilirias.com",
          orcidWrite: true,
        },
        "admin",
      ),
    ).rejects.toThrow("Member API");
  });
  it("starts a new reconciliation cutoff when switching to production", async () => {
    process.env.CROSSREF_LOGIN_ID = "live";
    process.env.CROSSREF_LOGIN_PASSWORD = "secret";
    const { settings } = setup({
      environment: "test",
      autoSince: "2020-01-01T00:00:00Z",
    });
    const c = await settings.save(
      {
        autoDeposit: true,
        environment: "production",
        registrant: "ILIRIAS",
        depositorName: "ILIRIAS",
        email: "a@ilirias.com",
        orcidWrite: false,
      },
      "admin",
    );
    expect(Date.parse(c.autoSince!)).toBeGreaterThan(Date.parse("2026-01-01"));
  });
});
