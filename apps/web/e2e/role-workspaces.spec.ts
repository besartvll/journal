import { expect, test } from "@playwright/test";

const password = process.env.E2E_PASSWORD ?? "ChangeMe123!";

const workspaces = [
  {
    role: "System Administrator",
    email: "admin@example.org",
    route: "/admin/dashboard",
    heading: "System administrator dashboard",
    menu: ["Dashboard", "Users", "Roles", "System settings", "Audit log"],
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
    route: "/author/dashboard",
    heading: "Author dashboard",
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

test("logout blocks a protected route", async ({ page }) => {
  await login(page, "author@example.org");
  await page.getByRole("button", { name: "Logout" }).click();
  await expect(page).toHaveURL(/\/login(?:\?redirect=.+)?$/);

  await page.goto("/author/dashboard");
  await expect(page).toHaveURL(/\/login\?redirect=/);
});

async function login(page: import("@playwright/test").Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: "Login", exact: true }).click();
}
