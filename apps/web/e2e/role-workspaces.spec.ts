import { expect, test } from "@playwright/test";

const password = process.env.E2E_PASSWORD ?? "ChangeMe123!";
const configuredApi = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"
).replace(/\/$/, "");
const apiBase = configuredApi.endsWith("/api")
  ? configuredApi
  : `${configuredApi}/api`;

const workspaces = [
  {
    role: "System Administrator",
    email: "admin@example.org",
    route: "/admin/dashboard",
    heading: "System administrator dashboard",
    menu: ["Dashboard", "Users", "Roles", "Audit log"],
  },
  {
    role: "Editor-in-Chief",
    email: "editor.in.chief@example.org",
    route: "/editor/dashboard",
    heading: "Editorial dashboard",
    menu: ["Dashboard", "Manuscripts", "Review schedule", "Communications"],
  },
  {
    role: "Managing Editor",
    email: "managing.editor@example.org",
    route: "/editor/dashboard",
    heading: "Editorial dashboard",
    menu: ["Dashboard", "Manuscripts", "Review schedule", "Communications"],
  },
  {
    role: "Handling Editor",
    email: "handling.editor@example.org",
    route: "/handling-editor/dashboard",
    heading: "Handling editor dashboard",
    menu: ["Dashboard", "Manuscripts", "Review schedule", "Communications"],
  },
  {
    role: "Reviewer",
    email: "reviewer@example.org",
    route: "/reviewer/dashboard",
    heading: "Reviewer dashboard",
    menu: ["Dashboard", "Manuscripts"],
  },
  {
    role: "Author",
    email: "author@example.org",
    route: "/dashboard",
    heading: "Dashboard",
    menu: ["Dashboard", "Manuscripts", "Submit"],
  },
  {
    role: "Production Editor",
    email: "production.editor@example.org",
    route: "/production/dashboard",
    heading: "Production dashboard",
    menu: ["Dashboard", "Manuscripts"],
  },
  {
    role: "Read-only Auditor",
    email: "auditor@example.org",
    route: "/audit/dashboard",
    heading: "Read-only audit dashboard",
    menu: ["Dashboard", "Manuscripts", "Audit log"],
  },
] as const;

const phaseTwoPages = [
  {
    role: "Managing Editor",
    email: "managing.editor@example.org",
    route: "/editor/submissions",
    heading: "Submission queue",
  },
  {
    role: "Handling Editor",
    email: "handling.editor@example.org",
    route: "/handling-editor/manuscripts",
    heading: "Assigned manuscripts",
  },
  {
    role: "Reviewer",
    email: "reviewer@example.org",
    route: "/reviewer/assignments",
    heading: "Reviewer assignments",
  },
  {
    role: "Author",
    email: "author@example.org",
    route: "/manuscripts/new",
    heading: "New manuscript submission",
  },
] as const;

for (const workspace of workspaces) {
  test(`${workspace.role} redirects, renders its menu, and restores`, async ({
    page,
  }) => {
    await login(page, workspace.email);
    await expect(page).toHaveURL(new RegExp(`${workspace.route}$`));
    await expect(
      page.getByRole("heading", { name: workspace.heading }),
    ).toBeVisible();

    const navigation = page.getByRole("navigation", {
      name: "Primary navigation",
    });
    for (const label of workspace.menu) {
      await expect(
        navigation.getByRole("link", { name: label, exact: true }),
      ).toBeVisible();
    }

    await page.reload();
    await expect(page).toHaveURL(new RegExp(`${workspace.route}$`));
    await expect(
      page.getByRole("heading", { name: workspace.heading }),
    ).toBeVisible();
  });
}

for (const phaseTwoPage of phaseTwoPages) {
  test(`${phaseTwoPage.role} can load the Phase 2 ${phaseTwoPage.heading}`, async ({
    page,
  }) => {
    await login(page, phaseTwoPage.email);
    await page.goto(phaseTwoPage.route);
    await expect(page).toHaveURL(new RegExp(`${phaseTwoPage.route}$`));
    await expect(
      page.getByRole("heading", { name: phaseTwoPage.heading }),
    ).toBeVisible();
  });
}

test("logout blocks a protected route", async ({ page }) => {
  await login(page, "author@example.org");
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign Out" }).click();
  await expect(page).toHaveURL(/\/login(?:\?redirect=.+)?$/);

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?redirect=/);
});

test("direct workspace and API access reject an Author", async ({ page }) => {
  const accessToken = await login(page, "author@example.org");

  const users = await page.request.get(`${apiBase}/users`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  expect(users.status()).toBe(403);

  const spoofedWorkspace = await page.request.post(
    `${apiBase}/auth/workspace`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: { roleKey: "SYSTEM_ADMINISTRATOR" },
    },
  );
  expect(spoofedWorkspace.status()).toBe(403);

  await page.goto("/admin/dashboard");
  await expect(page).toHaveURL(/\/access-denied(?:\?.*)?$/);
});

test("the Auditor cannot call a mutating manuscript API", async ({ page }) => {
  const accessToken = await login(page, "auditor@example.org");
  const mutation = await page.request.post(`${apiBase}/manuscripts`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: {},
  });
  expect(mutation.status()).toBe(403);
});

test("a multi-role workspace switch persists across refresh", async ({
  page,
}) => {
  await login(page, "multi.role@example.org");
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/workspace");
  await page.getByLabel("Role", { exact: true }).selectOption("REVIEWER");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page).toHaveURL(/\/reviewer\/dashboard$/);
  await page.reload();
  await expect(page).toHaveURL(/\/reviewer\/dashboard$/);
  await expect(
    page.getByRole("heading", { name: "Reviewer dashboard", exact: true }),
  ).toBeVisible();

  await page.goto("/workspace");
  await page.getByLabel("Role", { exact: true }).selectOption("AUTHOR");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("the root redirects to login when no refresh cookie exists", async ({
  page,
}) => {
  await page.context().clearCookies();
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?redirect=%2F$/);
});

test("a stale refresh cookie is cleared and never leaves the root loading", async ({
  page,
}) => {
  await page.context().addCookies([
    {
      name: "jms_refresh",
      value: "stale-token",
      url: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    },
  ]);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("Opening your workspace...")).not.toBeVisible();
  expect(
    (await page.context().cookies()).find(
      (cookie) => cookie.name === "jms_refresh",
    ),
  ).toBeUndefined();
});

test("a revoked refresh session is cleared and redirected to login", async ({
  page,
}) => {
  const accessToken = await login(page, "author@example.org");
  const refresh = (await page.context().cookies()).find(
    (cookie) => cookie.name === "jms_refresh",
  );
  expect(refresh).toBeDefined();
  await page.request.post(`${apiBase}/auth/logout`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: {},
  });
  await page.context().addCookies([
    {
      name: "jms_refresh",
      value: refresh!.value,
      url: "http://localhost:3000",
    },
  ]);

  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("a protected request refreshes and retries exactly once after 401", async ({
  page,
}) => {
  await login(page, "author@example.org");
  let dashboardCalls = 0;
  await page.route(`${apiBase}/dashboard/author`, async (route) => {
    dashboardCalls += 1;
    if (dashboardCalls === 1) {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: "{}",
      });
    } else {
      await route.continue();
    }
  });

  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await expect.poll(() => dashboardCalls).toBe(2);
});

test("obsolete workspace routes are not available", async ({ page }) => {
  await login(page, "author@example.org");
  await page.goto("/section-editor/dashboard");
  await expect(page.getByText("This page could not be found.")).toBeVisible();
});

async function login(page: import("@playwright/test").Page, email: string) {
  const startupRefresh = page.waitForResponse(
    (response) =>
      response.url() === `${apiBase}/auth/refresh` &&
      response.request().method() === "POST",
  );
  await page.goto("/login");
  await startupRefresh;
  await page.getByLabel("Email").fill(email);
  await page.locator('input[type="password"]').fill(password);
  const loginResponse = page.waitForResponse(
    (response) =>
      response.url() === `${apiBase}/auth/login` &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Login", exact: true }).click();
  const response = await loginResponse;
  expect(response.ok()).toBe(true);
  const session = (await response.json()) as {
    accessToken: string;
    redirectTo: string;
  };
  await page.waitForURL(
    (url) =>
      url.pathname === session.redirectTo || url.pathname === "/workspace",
  );
  if (new URL(page.url()).pathname === "/workspace") {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.waitForURL((url) => url.pathname !== "/workspace");
  }
  return session.accessToken;
}
