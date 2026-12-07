import { expect, test } from "@playwright/test";

const journalId = "998c9497-4dd0-4349-a581-4f330fe26f9f";
const articleTypeId = "26182379-99fc-43fb-8d37-b76c92691ca4";
const draftId = "120a7df8-8b4b-4f3b-bf62-e18b1f900e7f";

const jelCodes = [
  { code: "A10", label: "General", level: 3, parentCode: "A1" },
  {
    code: "C38",
    label: "Classification Methods",
    level: 3,
    parentCode: "C3",
  },
  {
    code: "F30",
    label: "International Finance: General",
    level: 3,
    parentCode: "F3",
  },
];

type DraftFixture = {
  id: string;
  manuscriptId: string;
  journalId: string;
  articleTypeId: string;
  status: string;
  title: string;
  shortTitle: string | null;
  abstract: string;
  coverLetter: string | null;
  ethicalDeclarations: string | null;
  fundingInformation: string | null;
  conflictOfInterest: string | null;
  dataAvailability: string | null;
  originalityConfirmed: boolean;
  notUnderReviewElsewhere: boolean;
  currentVersion: { id: string; versionId: string };
  keywords: Array<{ keyword: { value: string } }>;
  jelCodes: Array<{ jelCode: (typeof jelCodes)[number] }>;
  authors: Array<{
    authorOrder: number;
    isCorresponding: boolean;
    affiliation: string | null;
    author: {
      firstName: string;
      lastName: string;
      email: string;
      institution: string | null;
      country: string | null;
      orcid: string | null;
    };
  }>;
};

test("JEL and ORCID values survive a draft reload and API errors stay inline", async ({
  page,
}) => {
  const pageErrors: Error[] = [];
  let rejectNextPatch = false;
  let draft = manuscriptFixture();
  page.on("pageerror", (error) => pageErrors.push(error));
  await page.context().addCookies([
    {
      name: "jms_refresh",
      value: "mock-refresh-token",
      url: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    },
  ]);

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice(url.pathname.indexOf("/api/") + 4);

    if (path === "/auth/refresh" && request.method() === "POST") {
      await route.fulfill({ json: sessionFixture() });
      return;
    }
    if (path === "/notifications" && request.method() === "GET") {
      await route.fulfill({ json: { items: [], unread: 0 } });
      return;
    }
    if (path === "/journals" && request.method() === "GET") {
      await route.fulfill({
        json: [
          {
            id: journalId,
            name: "Journal of Economy and its Applications",
            articleTypes: [{ id: articleTypeId, name: "Research Article" }],
          },
        ],
      });
      return;
    }
    if (path === "/jel-codes" && request.method() === "GET") {
      await route.fulfill({ json: jelCodes });
      return;
    }
    if (path === "/manuscripts" && request.method() === "POST") {
      draft = applyDraftInput(draft, request.postDataJSON());
      await route.fulfill({ status: 201, json: draft });
      return;
    }
    if (path === `/manuscripts/${draftId}` && request.method() === "PATCH") {
      if (rejectNextPatch) {
        rejectNextPatch = false;
        await route.fulfill({
          status: 400,
          json: {
            message: "Only level 3 JEL codes may be selected: A1.",
            errors: {
              jelCodes: ["Only level 3 JEL codes may be selected: A1."],
            },
          },
        });
        return;
      }
      draft = applyDraftInput(draft, request.postDataJSON());
      await route.fulfill({ json: draft });
      return;
    }
    if (path === `/manuscripts/${draftId}` && request.method() === "GET") {
      await route.fulfill({ json: draft });
      return;
    }
    if (path === `/files/manuscript/${draftId}` && request.method() === "GET") {
      await route.fulfill({ json: [] });
      return;
    }

    await route.fulfill({ status: 404, json: { message: "Not mocked" } });
  });

  await page.goto("/manuscripts/new");
  await expect(
    page.getByRole("heading", { name: "New manuscript submission" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "2. Metadata" }).click();
  await page.getByLabel("Manuscript title").fill("Persistent JEL draft test");
  await selectJelCode(page, "C38");
  await expect(page.getByText("1 of 5 selected")).toBeVisible();

  await page.getByRole("button", { name: "3. Authors" }).click();
  await page.getByLabel("Affiliation").fill("University of Pristina");
  await page.getByLabel("ORCID").fill("https://orcid.org/0000-0002-1825-0097/");
  await expect(page.getByLabel("ORCID")).toHaveValue("0000-0002-1825-0097");

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(
    page.getByText("Your manuscript draft has been saved."),
  ).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`draft=${draftId}`));

  await page.reload();
  await expect(page.getByText(/Draft .* restored\./)).toBeVisible();
  await page.getByRole("button", { name: "2. Metadata" }).click();
  await expect(page.getByRole("button", { name: "Remove C38" })).toBeVisible();
  await expect(page.getByText("1 of 5 selected")).toBeVisible();

  await page.getByRole("button", { name: "Submit manuscript" }).click();
  await expect(
    page.getByText("Select at least 2 JEL codes.").first(),
  ).toBeVisible();

  await selectJelCode(page, "F30");
  rejectNextPatch = true;
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Only level 3 JEL codes may be selected: A1." }),
  ).toBeVisible();

  await page.getByRole("button", { name: "3. Authors" }).click();
  await page.getByLabel("ORCID").fill("0000-0002-1825-0098");
  await expect(page.getByLabel("ORCID")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(
    page.getByText("ORCID checksum is invalid.", { exact: true }).last(),
  ).toHaveText("ORCID checksum is invalid.");
  expect(pageErrors).toEqual([]);
});

test("final validation marks steps, lists every issue, and focuses the first invalid field", async ({
  page,
}) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", (error) => pageErrors.push(error));
  await page.context().addCookies([
    {
      name: "jms_refresh",
      value: "mock-refresh-token",
      url: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    },
  ]);

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice(url.pathname.indexOf("/api/") + 4);

    if (path === "/auth/refresh" && request.method() === "POST") {
      await route.fulfill({ json: sessionFixture() });
      return;
    }
    if (path === "/notifications" && request.method() === "GET") {
      await route.fulfill({ json: { items: [], unread: 0 } });
      return;
    }
    if (path === "/journals" && request.method() === "GET") {
      await route.fulfill({
        json: [
          {
            id: journalId,
            name: "Journal of Economy and its Applications",
            articleTypes: [{ id: articleTypeId, name: "Research Article" }],
          },
        ],
      });
      return;
    }
    if (path === "/jel-codes" && request.method() === "GET") {
      await route.fulfill({ json: jelCodes });
      return;
    }
    await route.fulfill({ status: 404, json: { message: "Not mocked" } });
  });

  await page.goto("/manuscripts/new");
  await expect(page.getByLabel("Journal").locator("option")).toHaveCount(2);
  await page.getByLabel("Journal").selectOption(journalId);
  await page.getByLabel("Article type").selectOption(articleTypeId);
  await page.getByRole("button", { name: "6. Review" }).click();
  await page.getByRole("button", { name: "Submit manuscript" }).click();

  const metadataTab = page.getByRole("button", { name: /^2\. Metadata/ });
  await expect(metadataTab).toHaveAttribute("aria-current", "step");
  await expect(metadataTab).toHaveAttribute("data-has-errors", "true");
  await expect(
    page.getByRole("button", { name: /^3\. Authors/ }),
  ).toHaveAttribute("data-has-errors", "true");
  await expect(
    page.getByRole("button", { name: /^4\. Files/ }),
  ).toHaveAttribute("data-has-errors", "true");
  await expect(
    page.getByRole("button", { name: /^5\. Declarations/ }),
  ).toHaveAttribute("data-has-errors", "true");

  const title = page.getByLabel("Manuscript title");
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Title is required.").last()).toBeVisible();
  await expect(page.getByText("Abstract is required.").last()).toBeVisible();
  await expect(
    page.getByText("Select at least 2 JEL codes.").last(),
  ).toBeVisible();

  const summary = page.getByRole("alert", {
    name: "Submission validation summary",
  });
  await expect(
    summary.getByText("Anonymous manuscript file is required."),
  ).toBeVisible();
  await expect(
    summary.getByText("Ethical declarations are required."),
  ).toBeVisible();

  await title.fill("A complete manuscript title");
  await expect(summary.getByText("Title is required.")).toHaveCount(0);
  await expect(title).toHaveAttribute("aria-invalid", "false");

  await page.getByRole("button", { name: /^4\. Files/ }).click();
  await expect(
    page
      .locator('[data-validation-field="anonymousManuscript"]')
      .getByText("Anonymous manuscript file is required."),
  ).toBeVisible();

  await page.getByRole("button", { name: /^5\. Declarations/ }).click();
  await expect(
    page
      .locator('[data-validation-field="ethicalDeclarations"]')
      .getByText("Ethical declarations are required."),
  ).toBeVisible();
  await expect(
    page.locator('[data-validation-field="originalityConfirmed"]'),
  ).toHaveAttribute("aria-invalid", "true");

  await page.getByRole("button", { name: /^6\. Review/ }).click();
  await expect(summary).toContainText("Abstract is required.");
  await expect(summary).toContainText("Select at least 2 JEL codes.");
  await expect(summary).toContainText(
    "Confirm that the manuscript is not under review elsewhere.",
  );
  expect(pageErrors).toEqual([]);
});

async function selectJelCode(
  page: import("@playwright/test").Page,
  code: string,
) {
  await page.getByRole("combobox", { name: "JEL classifications" }).fill(code);
  await page
    .getByRole("option", { name: new RegExp(`^${code}`) })
    .getByRole("button")
    .click();
}

function manuscriptFixture(): DraftFixture {
  return {
    id: draftId,
    manuscriptId: "JEA-2026-00999",
    journalId,
    articleTypeId,
    status: "DRAFT",
    title: "Persistent JEL draft test",
    shortTitle: null,
    abstract: "",
    coverLetter: null,
    ethicalDeclarations: null,
    fundingInformation: null,
    conflictOfInterest: null,
    dataAvailability: null,
    originalityConfirmed: false,
    notUnderReviewElsewhere: false,
    currentVersion: {
      id: "37ae71d1-19e1-41fc-8b6f-d478906832ea",
      versionId: "V1",
    },
    keywords: [],
    jelCodes: [],
    authors: [],
  };
}

function applyDraftInput(
  current: DraftFixture,
  input: Record<string, unknown>,
): DraftFixture {
  const authors = Array.isArray(input.authors)
    ? input.authors.map((entry) => {
        const author = entry as Record<string, unknown>;
        return {
          authorOrder: Number(author.authorOrder),
          isCorresponding: Boolean(author.isCorresponding),
          affiliation: String(author.institution ?? "") || null,
          author: {
            firstName: String(author.firstName ?? ""),
            lastName: String(author.lastName ?? ""),
            email: String(author.email ?? ""),
            institution: String(author.institution ?? "") || null,
            country: String(author.country ?? "") || null,
            orcid: String(author.orcid ?? "") || null,
          },
        };
      })
    : current.authors;
  const selected = Array.isArray(input.jelCodes)
    ? input.jelCodes.map((code) => ({
        jelCode: jelCodes.find((entry) => entry.code === String(code))!,
      }))
    : current.jelCodes;
  const keywords = Array.isArray(input.keywords)
    ? input.keywords.map((value) => ({ keyword: { value: String(value) } }))
    : current.keywords;

  return {
    ...current,
    ...input,
    shortTitle: (input.shortTitle as string | undefined) || null,
    authors,
    jelCodes: selected,
    keywords,
  } as DraftFixture;
}

function sessionFixture() {
  const user = {
    id: "c8966c44-dd2b-45c5-bba0-e24d78dc3608",
    email: "author@example.org",
    firstName: "Arta",
    lastName: "Krasniqi",
    fullName: "Arta Krasniqi",
    active: true,
    emailVerified: true,
    roles: [
      {
        key: "AUTHOR",
        name: "Author",
        active: true,
        primary: true,
        journalId: null,
      },
    ],
    primaryRoleKey: "AUTHOR",
    activeRoleKey: "AUTHOR",
    journalIds: [],
    permissions: [
      "dashboard.author",
      "journals.view",
      "manuscripts.create",
      "manuscripts.update_draft",
      "manuscripts.submit",
      "manuscripts.view_own",
    ],
    redirectTo: "/dashboard",
  };
  return {
    accessToken: "mock-access-token",
    expiresIn: "15m",
    redirectTo: user.redirectTo,
    user,
  };
}
