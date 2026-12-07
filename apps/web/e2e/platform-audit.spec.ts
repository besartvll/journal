import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// These tests mutate data and are intentionally restricted to the audit runner.
test.beforeAll(() => {
  if (
    process.env.DATABASE_URL !==
      "postgresql://audit:audit-local-only@127.0.0.1:15433/ilirias_audit?schema=public" ||
    process.env.E2E_BASE_URL !== "http://localhost:13000"
  )
    throw new Error(
      "Run with node scripts/audit-local.mjs e2e platform-audit.spec.ts against isolated audit services",
    );
});
test.describe.configure({ mode: "serial" });
const api = "http://localhost:13001/api";
const password = "AuditOnly123!";
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
let jea: string;
let imst: string;
let newJournal: string;
let adminToken: string;
let authorToken: string;
let registeredEmail: string;
let registeredId: string;

async function login(
  request: APIRequestContext,
  email: string,
  candidate = password,
) {
  const response = await request.post(`${api}/auth/login`, {
    data: { email, password: candidate },
  });
  expect(response.status(), `login status for ${email}`).toBe(201);
  return response.json();
}
const headers = (token: string) => ({ Authorization: `Bearer ${token}` });
async function uiLogin(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: "Login", exact: true }).click();
  await page.waitForURL((url) => url.pathname !== "/login");
  if (new URL(page.url()).pathname === "/workspace") {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.waitForURL((url) => url.pathname !== "/workspace");
  }
}
async function mailToken(
  request: APIRequestContext,
  email: string,
  path: string,
) {
  let token: string | undefined;
  await expect
    .poll(
      async () => {
        const messages = await (
          await request.get("http://127.0.0.1:18025/api/v1/messages")
        ).json();
        for (const message of messages.messages ?? []) {
          if (
            !(message.To ?? []).some(
              (to: { Address: string }) => to.Address === email,
            )
          )
            continue;
          const body = await (
            await request.get(
              `http://127.0.0.1:18025/api/v1/message/${message.ID}`,
            )
          ).json();
          const match = `${body.Text}\n${body.HTML}`.match(
            new RegExp(`${path}\\?token=([a-f0-9]+)`),
          );
          if (match) {
            token = match[1];
            break;
          }
        }
        return Boolean(token);
      },
      {
        timeout: 20000,
        message: "Local Mailpit received the requested security email",
      },
    )
    .toBe(true);
  return token!;
}

test.beforeAll(async ({ request }) => {
  jea = (
    await prisma.journal.findUniqueOrThrow({ where: { shortName: "JEA" } })
  ).id;
  imst = (
    await prisma.journal.upsert({
      where: { shortName: "IMST" },
      update: {},
      create: {
        shortName: "IMST",
        name: "Isolated IMST",
        contactEmail: "audit@example.org",
      },
    })
  ).id;
  newJournal = (
    await prisma.journal.upsert({
      where: { shortName: "AUDIT" },
      update: {},
      create: {
        shortName: "AUDIT",
        name: "Isolated audit journal",
        contactEmail: "audit@example.org",
      },
    })
  ).id;
  adminToken = (await login(request, "admin@example.org")).accessToken;
  authorToken = (await login(request, "author@example.org")).accessToken;
});
test.afterAll(async ({ request }) => {
  if (adminToken) {
    await request.put(`${api}/settings/system/maintenance`, {
      headers: headers(adminToken),
      data: { enabled: false, message: "Audit completed", confirm: true },
    });
    await request.put(`${api}/settings/system/navigation-labels`, {
      headers: headers(adminToken),
      data: { labels: [] },
    });
    await request.put(`${api}/settings/system/general`, {
      headers: headers(adminToken),
      data: {
        platformName: "ILIRIAS Management System",
        institutionName: "ILIRIAS Research Institute",
        contactEmail: "audit@example.org",
        timezone: "Europe/Budapest",
      },
    });
  }
  await prisma.$disconnect();
});

test("registration, local verification email, one-time token, password reset and session revocation", async ({
  request,
  page,
}) => {
  test.setTimeout(90000);
  registeredEmail = `audit-${Date.now()}@example.org`;
  const registration = await request.post(`${api}/auth/register`, {
    data: {
      email: registeredEmail,
      password,
      firstName: "Audit",
      lastName: "Registrant",
      acceptTerms: true,
      acceptPrivacy: true,
    },
  });
  expect(registration.status()).toBe(201);
  expect(
    (
      await request.post(`${api}/auth/login`, {
        data: { email: registeredEmail, password },
      })
    ).status(),
  ).toBe(403);
  const verification = await mailToken(
    request,
    registeredEmail,
    "verify-email",
  );
  await page.goto("/verify-email?email=audit%40example.org");
  await expect(page).toHaveURL(/\/verify-email/);
  expect(
    (
      await request.post(`${api}/auth/verify-email`, {
        data: { token: verification },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await request.post(`${api}/auth/verify-email`, {
        data: { token: verification },
      })
    ).status(),
  ).toBe(401);
  const session = await login(request, registeredEmail);
  registeredId = session.user.id;
  expect(
    session.user.roles.some(
      (role: { key: string }) => role.key === "REGISTERED_USER",
    ),
  ).toBe(true);
  expect(
    (
      await request.post(`${api}/auth/forgot-password`, {
        data: { email: registeredEmail },
      })
    ).status(),
  ).toBe(201);
  const reset = await mailToken(request, registeredEmail, "reset-password");
  expect(
    (
      await request.post(`${api}/auth/reset-password`, {
        data: { token: reset, password: "NewAuditOnly123!" },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await request.get(`${api}/auth/me`, {
        headers: headers(session.accessToken),
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.post(`${api}/auth/reset-password`, {
        data: { token: reset, password: "NewAuditOnly123!" },
      })
    ).status(),
  ).toBe(401);
  await login(request, registeredEmail, "NewAuditOnly123!");
  // Restore the fixture password through the actual change-password flow.
  const next = await login(request, registeredEmail, "NewAuditOnly123!");
  expect(
    (
      await request.post(`${api}/auth/change-password`, {
        headers: headers(next.accessToken),
        data: { currentPassword: "NewAuditOnly123!", newPassword: password },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await request.get(`${api}/auth/me`, {
        headers: headers(next.accessToken),
      })
    ).status(),
  ).toBe(401);
});

test("all non-admin roles are denied both administrative sections in the real API", async ({
  request,
}) => {
  for (const email of [
    "editor.in.chief@example.org",
    "managing.editor@example.org",
    "handling.editor@example.org",
    "reviewer@example.org",
    "author@example.org",
    "production.editor@example.org",
    "auditor@example.org",
    registeredEmail,
  ]) {
    const { accessToken } = await login(request, email);
    for (const section of [
      "security",
      "maintenance",
      "maintenance/services",
      "security/sessions",
      "security/history",
      "maintenance/publication-jobs",
    ]) {
      expect(
        (
          await request.get(`${api}/settings/system/${section}`, {
            headers: headers(accessToken),
          })
        ).status(),
        `${email}: ${section}`,
      ).toBe(403);
    }
  }
});

test("journal workspace isolation and a single Author option in JEA, IMST and a new journal", async ({
  request,
  page,
}) => {
  const authorRole = await prisma.role.findUniqueOrThrow({
    where: { key: "AUTHOR" },
  });
  await prisma.userRole.upsert({
    where: {
      userId_roleId_journalId: {
        userId: registeredId,
        roleId: authorRole.id,
        journalId: jea,
      },
    },
    update: { active: true },
    create: { userId: registeredId, roleId: authorRole.id, journalId: jea },
  });
  const reviewer = await login(request, "reviewer@example.org");
  for (const journalId of [imst, newJournal]) {
    expect(
      (
        await request.post(`${api}/auth/workspace`, {
          headers: headers(reviewer.accessToken),
          data: { roleKey: "REVIEWER", journalId },
        })
      ).status(),
    ).toBe(403);
  }
  await uiLogin(page, registeredEmail);
  await page.goto("/workspace");
  for (const journalId of [jea, imst, newJournal]) {
    await page.getByLabel("Journal", { exact: true }).selectOption(journalId);
    const roles = page.getByLabel("Role", { exact: true });
    await expect(roles.locator("option", { hasText: /^Author$/ })).toHaveCount(
      1,
    );
    await expect(roles).toHaveValue(
      journalId === jea ? "AUTHOR" : "REGISTERED_USER",
    );
  }
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.reload();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("security UI saves policy, login locks at threshold, admin unlock restores login", async ({
  request,
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await uiLogin(page, "admin@example.org");
  await page.goto("/admin/settings/security");
  await page.getByLabel("Maximum failed attempts").fill("3");
  await page.getByLabel("Lock duration (minutes)").fill("1");
  await page.getByRole("button", { name: "Save login policy" }).click();
  await expect(page.getByRole("status")).toHaveText("Login policy saved.");
  for (let i = 0; i < 3; i++)
    expect(
      (
        await request.post(`${api}/auth/login`, {
          data: { email: registeredEmail, password: "wrong" },
        })
      ).status(),
    ).toBe(401);
  expect(
    (
      await request.post(`${api}/auth/login`, {
        data: { email: registeredEmail, password },
      })
    ).status(),
  ).toBe(401);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Unlock", exact: true }),
  ).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Account unlocked.");
  await login(request, registeredEmail);
  const history = await (
    await request.get(
      `${api}/settings/system/security/history?action=auth.account_unlocked`,
      { headers: headers(adminToken) },
    )
  ).json();
  expect(
    history.records.some(
      (event: { entityId: string }) => event.entityId === registeredId,
    ),
  ).toBe(true);
  expect(pageErrors).toEqual([]);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "tmp-output/audit-security-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("button", { name: "Save login policy" }),
  ).toBeVisible();
  await page.screenshot({
    path: "tmp-output/audit-security-mobile.png",
    fullPage: true,
  });
});

test("session revocation rejects an existing access token and refresh cookie without leaking hashes", async ({
  request,
}) => {
  const session = await login(request, registeredEmail);
  const sessions = await (
    await request.get(
      `${api}/settings/system/security/sessions?userId=${registeredId}`,
      { headers: headers(adminToken) },
    )
  ).json();
  expect(sessions.records.length).toBeGreaterThan(0);
  expect(JSON.stringify(sessions)).not.toMatch(
    /refreshTokenHash|passwordHash|PASSWORD_PEPPER|JWT_ACCESS_SECRET/,
  );
  expect(
    (
      await request.post(
        `${api}/settings/system/security/users/${registeredId}/revoke-sessions`,
        { headers: headers(adminToken), data: { confirm: true } },
      )
    ).status(),
  ).toBe(201);
  expect(
    (
      await request.get(`${api}/auth/me`, {
        headers: headers(session.accessToken),
      })
    ).status(),
  ).toBe(401);
  expect(
    (await request.post(`${api}/auth/refresh`, { data: {} })).status(),
  ).toBe(401);
});

test("concurrent failed logins honor the configured limit and an expired lock starts a new window", async ({
  request,
}) => {
  await login(request, registeredEmail);
  const responses = await Promise.all(
    Array.from({ length: 4 }, () =>
      request.post(`${api}/auth/login`, {
        data: { email: registeredEmail, password: "wrong" },
      }),
    ),
  );
  expect(responses.map((response) => response.status())).toEqual([
    401, 401, 401, 401,
  ]);
  const locked = await prisma.user.findUniqueOrThrow({
    where: { id: registeredId },
  });
  expect(locked.failedLoginCount).toBe(3);
  expect(locked.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  await prisma.user.update({
    where: { id: registeredId },
    data: { lockedUntil: new Date(Date.now() - 1000) },
  });
  expect(
    (
      await request.post(`${api}/auth/login`, {
        data: { email: registeredEmail, password: "wrong" },
      })
    ).status(),
  ).toBe(401);
  const expired = await prisma.user.findUniqueOrThrow({
    where: { id: registeredId },
  });
  expect(expired.failedLoginCount).toBe(1);
  expect(expired.lockedUntil).toBeNull();
  expect(
    (
      await request.post(
        `${api}/settings/system/security/users/${registeredId}/unlock`,
        { headers: headers(adminToken), data: { confirm: true } },
      )
    ).status(),
  ).toBe(201);
  await login(request, registeredEmail);
});

test("a refresh session is consumed once under concurrent requests", async ({
  request,
}) => {
  expect(
    (
      await request.post(
        `${api}/settings/system/security/users/${registeredId}/revoke-sessions`,
        { headers: headers(adminToken), data: { confirm: true } },
      )
    ).status(),
  ).toBe(201);
  const previous = await login(request, registeredEmail);
  const cookie = (await request.storageState()).cookies.find(
    (item) => item.name === "jms_refresh",
  )!;
  const rotated = await Promise.all(
    [0, 1].map(() =>
      request.post(`${api}/auth/refresh`, {
        headers: { Cookie: `jms_refresh=${cookie.value}` },
        data: {},
      }),
    ),
  );
  expect(rotated.map((response) => response.status()).sort()).toEqual([
    201, 401,
  ]);
  expect(
    (
      await request.get(`${api}/auth/me`, {
        headers: headers(previous.accessToken),
      })
    ).status(),
  ).toBe(401);
  expect(
    await prisma.userSession.count({
      where: { userId: registeredId, revokedAt: null },
    }),
  ).toBe(1);
});

test("maintenance UI and backend enforce restrictions and restore normal access", async ({
  request,
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const ordinary = await browser.newContext();
  const ordinaryPage = await ordinary.newPage();
  await uiLogin(ordinaryPage, "author@example.org");
  await uiLogin(page, "admin@example.org");
  await page.goto("/admin/settings/maintenance");
  await expect(
    page.getByRole("heading", { name: "Service checks" }),
  ).toBeVisible();
  await expect(page.getByText("unverified:", { exact: false })).toBeVisible();
  await page.getByLabel("Restrict ordinary users").check();
  await page.getByLabel("Message for users").fill("Isolated audit maintenance");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Save maintenance mode" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Maintenance settings saved.",
  );
  expect(
    (
      await request.get(`${api}/users/me/profile`, {
        headers: headers(authorToken),
      })
    ).status(),
  ).toBe(503);
  expect(
    (
      await request.get(`${api}/settings/system/maintenance`, {
        headers: headers(adminToken),
      })
    ).status(),
  ).toBe(200);
  await ordinaryPage.reload();
  await expect(
    ordinaryPage.getByRole("heading", { name: "Platform maintenance" }),
  ).toBeVisible();
  await expect(
    ordinaryPage.getByText("Isolated audit maintenance", { exact: true }),
  ).toBeVisible();
  await ordinaryPage.setViewportSize({ width: 390, height: 844 });
  await ordinaryPage.screenshot({
    path: "tmp-output/audit-maintenance-mobile.png",
    fullPage: true,
  });
  await page.getByLabel("Restrict ordinary users").uncheck();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Save maintenance mode" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Maintenance settings saved.",
  );
  expect(
    (
      await request.get(`${api}/users/me/profile`, {
        headers: headers(authorToken),
      })
    ).status(),
  ).toBe(200);
  await expect(
    ordinaryPage.getByRole("heading", { name: "Platform maintenance" }),
  ).toHaveCount(0, { timeout: 20000 });
  await ordinary.close();
});

test("platform name and navigation labels reach another browser and can be restored", async ({
  request,
  page,
  browser,
}) => {
  const general = {
    platformName: "Audit ILIRIAS",
    institutionName: "Audit Institute",
    contactEmail: "audit@example.org",
    timezone: "Europe/Budapest",
  };
  expect(
    (
      await request.put(`${api}/settings/system/general`, {
        headers: headers(adminToken),
        data: general,
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await request.put(`${api}/settings/system/navigation-labels`, {
        headers: headers(adminToken),
        data: { labels: [{ id: "dashboard", label: "Audit Author Home" }] },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await request.put(`${api}/settings/system/navigation-labels`, {
        headers: headers(authorToken),
        data: { labels: [] },
      })
    ).status(),
  ).toBe(403);
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await uiLogin(otherPage, "author@example.org");
  await expect(otherPage).toHaveTitle("Audit ILIRIAS");
  await expect(
    otherPage
      .getByRole("navigation", { name: "Primary navigation" })
      .getByRole("link", { name: "Audit Author Home", exact: true }),
  ).toBeVisible();
  await otherPage.reload();
  await expect(otherPage).toHaveTitle("Audit ILIRIAS");
  // Wait for the authenticated page, not just the public identity request, before
  // another reload can abort the in-flight one-time refresh response.
  await expect(
    otherPage
      .getByRole("navigation", { name: "Primary navigation" })
      .getByRole("link", { name: "Audit Author Home", exact: true }),
  ).toBeVisible();
  expect(
    (
      await request.put(`${api}/settings/system/navigation-labels`, {
        headers: headers(adminToken),
        data: { labels: [] },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await request.put(`${api}/settings/system/general`, {
        headers: headers(adminToken),
        data: {
          ...general,
          platformName: "ILIRIAS Management System",
          institutionName: "ILIRIAS Research Institute",
        },
      })
    ).status(),
  ).toBe(200);
  await otherPage.reload();
  await expect(otherPage).toHaveTitle("ILIRIAS Management System");
  await expect(
    otherPage
      .getByRole("navigation", { name: "Primary navigation" })
      .getByRole("link", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await other.close();
  await uiLogin(page, "admin@example.org");
  await page.goto("/workspace");
  await expect(
    page.getByRole("button", { name: "System Administration", exact: true }),
  ).toBeVisible();
});
