import { expect, test } from "@playwright/test";

const manuscriptId = "5402038a-f431-445e-82fa-9cf87f73e1b7";
const journalId = "998c9497-4dd0-4349-a581-4f330fe26f9f";
const versionId = "78c4c4c3-df87-4b19-95a2-b7d09fcd5ba1";
const handlingEditorId = "9c857f16-6894-48b7-82d2-7358bb1ecfd8";

test("Managing Editor completes screening and assigns a Handling Editor from the register", async ({
  page,
}) => {
  let manuscript = manuscriptFixture();
  let screenings: Record<string, unknown>[] = [];
  let assignments: Record<string, unknown>[] = [];
  let rejectNextScreening = true;
  const screeningOutcomes: string[] = [];

  await authenticate(page, managingEditorSession());
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = apiPath(request.url());

    if (path === "/auth/refresh" && request.method() === "POST") {
      await route.fulfill({ json: managingEditorSession() });
      return;
    }
    if (path === "/notifications" && request.method() === "GET") {
      await route.fulfill({ json: { items: [], unread: 0 } });
      return;
    }
    if (
      path === `/review-rounds/manuscript/${manuscriptId}` ||
      path === "/production"
    ) {
      await route.fulfill({ json: [] });
      return;
    }
    if (path.startsWith("/manuscripts?") && request.method() === "GET") {
      await route.fulfill({
        json: { items: [manuscript], total: 1, page: 1, pageSize: 20 },
      });
      return;
    }
    if (path === `/manuscripts/${manuscriptId}` && request.method() === "GET") {
      await route.fulfill({ json: manuscript });
      return;
    }
    if (
      path === `/files/manuscript/${manuscriptId}` &&
      request.method() === "GET"
    ) {
      await route.fulfill({ json: fileFixtures() });
      return;
    }
    if (
      path === `/editorial-screening/${manuscriptId}` &&
      request.method() === "GET"
    ) {
      await route.fulfill({ json: screenings });
      return;
    }
    if (
      path === `/editor-assignments/manuscript/${manuscriptId}` &&
      request.method() === "GET"
    ) {
      await route.fulfill({ json: assignments });
      return;
    }
    if (
      path === `/editor-assignments/eligible?journalId=${journalId}` &&
      request.method() === "GET"
    ) {
      await route.fulfill({ json: eligibleEditors() });
      return;
    }
    if (path === "/editorial-screening" && request.method() === "POST") {
      const body = request.postDataJSON() as Record<string, unknown>;
      screeningOutcomes.push(String(body.outcome));
      if (rejectNextScreening) {
        rejectNextScreening = false;
        await route.fulfill({
          status: 409,
          json: { message: "Screening was updated by another editor." },
        });
        return;
      }
      screenings = [
        {
          id: `screening-${screenings.length + 1}`,
          versionId,
          outcome: body.outcome,
          message: body.message,
          plagiarismNotes: body.plagiarismNotes || null,
          completedAt: new Date().toISOString(),
        },
        ...screenings,
      ];
      manuscript = withStatus(
        manuscript,
        body.outcome === "RETURN_FOR_CORRECTION"
          ? "RETURNED_FOR_TECHNICAL_CORRECTIONS"
          : "AWAITING_EDITOR_ASSIGNMENT",
        String(body.message),
      );
      await route.fulfill({ json: { screening: screenings[0] } });
      return;
    }
    if (
      path === `/editor-assignments/manuscript/${manuscriptId}` &&
      request.method() === "POST"
    ) {
      const body = request.postDataJSON() as { handlingEditorId: string };
      expect(body.handlingEditorId).toBe(handlingEditorId);
      assignments = [activeAssignment()];
      manuscript = withStatus(
        manuscript,
        "EDITOR_ASSIGNED",
        "Assigned to Dr. Luan Berisha.",
      );
      await route.fulfill({ status: 201, json: assignments[0] });
      return;
    }
    await route.fulfill({
      status: 404,
      json: { message: `Not mocked: ${path}` },
    });
  });

  await page.goto("/manuscripts");
  await expect(
    page.getByRole("heading", { name: "Manuscript register" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Open screening" }).click();
  await expect(page).toHaveURL(`/editor/submissions/${manuscriptId}`);

  await expect(
    page.getByText("A Phase 2 screening manuscript").first(),
  ).toBeVisible();
  await expect(page.getByText("A10 - General")).toBeVisible();
  await expect(page.getByText("anonymous manuscript.pdf")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Screening actions" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Return for correction" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Pass screening" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Return for correction" }).click();
  await expect(
    page.getByText("Enter screening comments or a reason before continuing."),
  ).toBeVisible();

  await page
    .getByLabel("Screening comments / reason")
    .fill("Please correct the anonymized manuscript metadata.");
  await page.getByRole("button", { name: "Return for correction" }).click();
  await expect(
    page.getByText("Screening was updated by another editor."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Return for correction" }).click();
  await expect(
    page.getByText("Manuscript returned to the Author for correction."),
  ).toBeVisible();
  await expect(page.getByText("Returned for correction").first()).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Pass screening" }),
  ).toHaveCount(0);

  manuscript = withStatus(
    manuscript,
    "SUBMITTED",
    "Corrected manuscript resubmitted by Author.",
  );
  manuscript = {
    ...manuscript,
    currentVersion: { ...manuscript.currentVersion, versionNumber: 2 },
  };
  await page.reload();
  await expect(page.getByText("Resubmitted").first()).toBeVisible();
  const screeningChecks = page.getByRole("checkbox");
  await expect(screeningChecks).toHaveCount(8);
  for (let index = 0; index < 8; index += 1) {
    await screeningChecks.nth(index).check();
    await expect(screeningChecks.nth(index)).toBeChecked();
  }
  await page
    .getByLabel("Screening comments / reason")
    .fill("All Phase 2 screening checks passed.");
  await page.getByRole("button", { name: "Pass screening" }).click();

  await expect(page.getByText("Screening passed").first()).toBeVisible();
  await expect(
    page.getByText("Screening passed. Select a Handling Editor to continue."),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Assign Handling Editor" }),
  ).toBeVisible();

  await page.getByLabel("Search eligible Handling Editors").fill("Luan");
  await expect(page.getByLabel("Eligible editor")).toHaveValue(
    handlingEditorId,
  );
  await page.getByRole("button", { name: "Assign", exact: true }).click();

  await expect(
    page.getByText("Handling Editor assigned successfully."),
  ).toBeVisible();
  await expect(
    page.getByText("Handling Editor assigned").first(),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Active Handling Editor" }),
  ).toBeVisible();
  await expect(
    page.getByText("Dr. Luan Berisha", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Pass screening" }),
  ).toHaveCount(0);
  expect(screeningOutcomes).toEqual([
    "RETURN_FOR_CORRECTION",
    "RETURN_FOR_CORRECTION",
    "PROCEED_TO_REVIEW",
  ]);
});

test("Author cannot access Managing Editor screening controls", async ({
  page,
}) => {
  await authenticate(page, authorSession());
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = apiPath(request.url());
    if (path === "/auth/refresh" && request.method() === "POST") {
      await route.fulfill({ json: authorSession() });
      return;
    }
    if (path === "/notifications" && request.method() === "GET") {
      await route.fulfill({ json: { items: [], unread: 0 } });
      return;
    }
    if (path === `/manuscripts/${manuscriptId}` && request.method() === "GET") {
      await route.fulfill({ json: manuscriptFixture() });
      return;
    }
    await route.fulfill({ status: 403, json: { message: "Forbidden" } });
  });

  await page.goto(`/editor/submissions/${manuscriptId}`);
  await expect(page).toHaveURL(/\/access-denied$/);
  await expect(
    page.getByRole("button", { name: "Return for correction" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Pass screening" }),
  ).toHaveCount(0);
});

function manuscriptFixture() {
  const submittedAt = "2026-08-16T10:00:00.000Z";
  return {
    id: manuscriptId,
    manuscriptId: "26-JEA-0042",
    journalId,
    title: "A Phase 2 screening manuscript",
    abstract: "A".repeat(140),
    status: "SUBMITTED",
    submissionDate: submittedAt,
    updatedAt: submittedAt,
    currentVersion: {
      id: versionId,
      versionId: "26-JEA-0042-001",
      versionNumber: 1,
    },
    articleType: { name: "Research Article" },
    journal: { name: "Journal of Economy and its Applications" },
    ethicalDeclarations: "Ethics approval was not required.",
    fundingInformation: "No external funding.",
    conflictOfInterest: "No conflicts declared.",
    dataAvailability: "Data is available on request.",
    originalityConfirmed: true,
    notUnderReviewElsewhere: true,
    keywords: [{ keyword: { value: "economics" } }],
    jelCodes: [{ jelCode: { code: "A10", label: "General" } }],
    versions: [
      {
        id: versionId,
        versionId: "26-JEA-0042-001",
        versionNumber: 1,
        status: "SUBMITTED",
        submittedAt,
      },
    ],
    authors: [
      {
        authorOrder: 1,
        isCorresponding: true,
        affiliation: "University of Pristina",
        firstNameSnapshot: "Arta",
        lastNameSnapshot: "Krasniqi",
        emailSnapshot: "author@example.org",
        orcidSnapshot: "0000-0002-1825-0097",
        institutionSnapshot: "University of Pristina",
        author: {
          fullName: "Arta Krasniqi",
          email: "author@example.org",
          orcid: "0000-0002-1825-0097",
        },
      },
    ],
    statusHistory: [
      {
        id: "history-submitted",
        previousStatus: "DRAFT",
        newStatus: "SUBMITTED",
        reason: "Final manuscript submission received.",
        changedAt: submittedAt,
      },
    ],
  };
}

function withStatus(
  manuscript: ReturnType<typeof manuscriptFixture>,
  status: string,
  reason: string,
) {
  return {
    ...manuscript,
    status,
    statusHistory: [
      {
        id: `history-${manuscript.status}-${status}`,
        previousStatus: manuscript.status,
        newStatus: status,
        reason,
        changedAt: new Date().toISOString(),
      },
      ...manuscript.statusHistory,
    ],
  };
}

function fileFixtures() {
  const uploadedAt = "2026-08-16T09:58:00.000Z";
  return [
    {
      id: "file-anonymous",
      versionId,
      originalFilename: "anonymous manuscript.pdf",
      mimeType: "application/pdf",
      sizeBytes: 2048,
      category: "ANONYMOUS_MANUSCRIPT",
      processingStatus: "UPLOADED",
      uploadedAt,
    },
    {
      id: "file-title-page",
      versionId,
      originalFilename: "title page.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeBytes: 1024,
      category: "TITLE_PAGE",
      processingStatus: "UPLOADED",
      uploadedAt,
    },
  ];
}

function eligibleEditors() {
  return [
    {
      id: handlingEditorId,
      fullName: "Dr. Luan Berisha",
      email: "handling.editor@example.org",
      institution: "University of Pristina",
      expertise: ["macroeconomics", "econometrics"],
      _count: { editorAssignments: 1 },
    },
  ];
}

function activeAssignment() {
  return {
    id: "assignment-1",
    editorId: handlingEditorId,
    active: true,
    assignedAt: new Date().toISOString(),
    endedAt: null,
    notes: null,
    editor: {
      id: handlingEditorId,
      fullName: "Dr. Luan Berisha",
      email: "handling.editor@example.org",
      institution: "University of Pristina",
    },
  };
}

async function authenticate(
  page: import("@playwright/test").Page,
  session: ReturnType<typeof managingEditorSession>,
) {
  await page.context().addCookies([
    {
      name: "jms_refresh",
      value: "mock-refresh-token",
      url: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    },
  ]);
  await page.route("**/api/auth/refresh", async (route) => {
    await route.fulfill({ json: session });
  });
}

function apiPath(url: string) {
  const parsed = new URL(url);
  return `${parsed.pathname.slice(parsed.pathname.indexOf("/api/") + 4)}${parsed.search}`;
}

function managingEditorSession() {
  return sessionFixture(
    "MANAGING_EDITOR",
    "Managing Editor",
    [
      "dashboard.editorial",
      "manuscripts.view_all",
      "manuscripts.screen",
      "manuscripts.assign_editor",
    ],
    "/editor/dashboard",
  );
}

function authorSession() {
  return sessionFixture(
    "AUTHOR",
    "Author",
    ["manuscripts.view_own", "manuscripts.create", "manuscripts.submit"],
    "/dashboard",
  );
}

function sessionFixture(
  roleKey: string,
  roleName: string,
  permissions: string[],
  redirectTo: string,
) {
  const user = {
    id: "user-1",
    email:
      roleKey === "AUTHOR"
        ? "author@example.org"
        : "managing.editor@example.org",
    firstName: "Test",
    lastName: "User",
    fullName: `Test ${roleName}`,
    active: true,
    emailVerified: true,
    roles: [
      {
        key: roleKey,
        name: roleName,
        active: true,
        primary: true,
        journalId: roleKey === "AUTHOR" ? null : journalId,
      },
    ],
    primaryRoleKey: roleKey,
    activeRoleKey: roleKey,
    journalIds: roleKey === "AUTHOR" ? [] : [journalId],
    permissions,
    redirectTo,
  };
  return {
    accessToken: "mock-access-token",
    expiresIn: "15m",
    redirectTo,
    user,
  };
}
