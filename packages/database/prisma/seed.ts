import { PrismaClient, User } from "@prisma/client";
import { PERMISSIONS, ROLE_PERMISSION_MATRIX } from "@jms/shared";
import * as argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  const seedPassword = process.env.SEED_USER_PASSWORD ?? "ChangeMe123!";
  const passwordHash = await argon2.hash(
    `${seedPassword}${process.env.PASSWORD_PEPPER ?? ""}`,
  );
  const journal = await prisma.journal.upsert({
    where: { shortName: "JEA" },
    update: {},
    create: {
      name: "Journal of Economy and its Applications",
      shortName: "JEA",
      issn: "2955-0001",
      eIssn: "2955-0002",
      publisher: "JEA Editorial Office",
      website: "https://example.org/jea",
      contactEmail: "editorial-office@example.org",
      editorialOfficeAddress: "Pristina, Kosovo",
      defaultLanguage: "en",
      supportedLanguages: ["en", "sq"],
      reviewModel: "DOUBLE_BLIND",
      timeZone: "Europe/Budapest",
    },
  });

  for (const permission of Object.values(PERMISSIONS)) {
    await prisma.permission.upsert({
      where: { key: permission },
      update: {},
      create: { key: permission, description: permission.replaceAll(".", " ") },
    });
  }

  for (const [roleName, permissions] of Object.entries(
    ROLE_PERMISSION_MATRIX,
  )) {
    const role = await prisma.role.upsert({
      where: { name: roleName },
      update: {},
      create: { name: roleName, systemRole: true },
    });
    for (const permissionKey of permissions) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { key: permissionKey },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }

  const articleTypes = [
    "Research Article",
    "Review Article",
    "Short Communication",
    "Case Study",
  ];
  for (const name of articleTypes) {
    await prisma.articleType.upsert({
      where: { journalId_name: { journalId: journal.id, name } },
      update: {},
      create: { journalId: journal.id, name },
    });
  }

  for (const country of [
    ["XK", "Kosovo"],
    ["AL", "Albania"],
    ["US", "United States"],
    ["GB", "United Kingdom"],
    ["DE", "Germany"],
  ] as const) {
    await prisma.country.upsert({
      where: { iso2: country[0] },
      update: { name: country[1] },
      create: { iso2: country[0], name: country[1] },
    });
  }

  for (const [code, label] of [
    ["C10", "Econometric and Statistical Methods"],
    ["E10", "General Aggregative Models"],
    ["F30", "International Finance"],
    ["G20", "Financial Institutions and Services"],
    ["O10", "Economic Development"],
  ] as const) {
    await prisma.jelCode.upsert({
      where: { code },
      update: { label },
      create: { code, label },
    });
  }

  const seedUsers = [
    {
      email: "admin@example.org",
      firstName: "System",
      lastName: "Administrator",
      fullName: "System Administrator",
      role: "System Administrator",
      institution: "JEA",
    },
    {
      email: "editor.in.chief@example.org",
      firstName: "Elira",
      lastName: "Chief",
      fullName: "Elira Chief",
      role: "Editor-in-Chief",
      institution: "JEA",
    },
    {
      email: "managing.editor@example.org",
      firstName: "Mira",
      lastName: "Editor",
      fullName: "Mira Editor",
      role: "Managing Editor",
      institution: "JEA",
    },
    {
      email: "handling.editor@example.org",
      firstName: "Ibrahim",
      lastName: "Hoxha",
      fullName: "Ibrahim Hoxha",
      role: "Handling Editor",
      institution: "JEA",
    },
    {
      email: "section.editor@example.org",
      firstName: "Nora",
      lastName: "Section",
      fullName: "Nora Section",
      role: "Section Editor",
      institution: "JEA",
    },
    {
      email: "board.member@example.org",
      firstName: "Arben",
      lastName: "Board",
      fullName: "Arben Board",
      role: "Editorial Board Member",
      institution: "JEA",
    },
    {
      email: "reviewer@example.org",
      firstName: "Lena",
      lastName: "Reviewer",
      fullName: "Dr. Lena Reviewer",
      role: "Reviewer",
      institution: "London School of Economics",
    },
    {
      email: "author@example.org",
      firstName: "Arta",
      lastName: "Krasniqi",
      fullName: "Arta Krasniqi",
      role: "Author",
      institution: "University of Pristina",
    },
    {
      email: "production.editor@example.org",
      firstName: "Drita",
      lastName: "Production",
      fullName: "Drita Production",
      role: "Production Editor",
      institution: "JEA",
    },
    {
      email: "auditor@example.org",
      firstName: "Rinor",
      lastName: "Auditor",
      fullName: "Rinor Auditor",
      role: "Read-only Auditor",
      institution: "JEA",
    },
  ] as const;

  const users = new Map<string, User>();
  for (const entry of seedUsers) {
    const user = await prisma.user.upsert({
      where: { email: entry.email },
      update: {
        firstName: entry.firstName,
        lastName: entry.lastName,
        fullName: entry.fullName,
        passwordHash,
        active: true,
        emailVerifiedAt: new Date(),
      },
      create: {
        email: entry.email,
        passwordHash,
        firstName: entry.firstName,
        lastName: entry.lastName,
        fullName: entry.fullName,
        institution: entry.institution,
        country: "Kosovo",
        emailVerifiedAt: new Date(),
      },
    });
    await prisma.userSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    users.set(entry.email, user);
  }

  for (const entry of seedUsers) {
    const user = users.get(entry.email)!;
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: entry.role },
    });
    await prisma.userRole.upsert({
      where: {
        userId_roleId_journalId: {
          userId: user.id,
          roleId: role.id,
          journalId: journal.id,
        },
      },
      update: {},
      create: { userId: user.id, roleId: role.id, journalId: journal.id },
    });
  }

  const managingEditor = users.get("managing.editor@example.org")!;
  const authorUser = users.get("author@example.org")!;
  const reviewerUser = users.get("reviewer@example.org")!;

  const author = await prisma.author.upsert({
    where: { email: "author@example.org" },
    update: {},
    create: {
      userId: authorUser.id,
      firstName: "Arta",
      lastName: "Krasniqi",
      fullName: "Arta Krasniqi",
      email: "author@example.org",
      institution: "University of Pristina",
      country: "Kosovo",
    },
  });

  const coauthor = await prisma.author.upsert({
    where: { email: "coauthor@example.org" },
    update: {},
    create: {
      firstName: "Besnik",
      lastName: "Gashi",
      fullName: "Besnik Gashi",
      email: "coauthor@example.org",
      institution: "University of Tirana",
      country: "Albania",
    },
  });

  const reviewer = await prisma.reviewer.upsert({
    where: { email: "reviewer@example.org" },
    update: { userId: reviewerUser.id },
    create: {
      userId: reviewerUser.id,
      name: "Dr. Lena Reviewer",
      email: "reviewer@example.org",
      institution: "London School of Economics",
      country: "United Kingdom",
      expertise: ["macroeconomics", "applied econometrics"],
      keywords: ["inflation", "trade", "growth"],
      maximumActiveReviews: 4,
      currentActiveReviews: 1,
      invitationAcceptanceRate: 82.5,
      onTimeReviewRate: 91.0,
      totalReviewsCompleted: 24,
      reviewerRating: 4.7,
    },
  });

  const articleType = await prisma.articleType.findFirstOrThrow({
    where: { journalId: journal.id, name: "Research Article" },
  });
  const manuscript = await prisma.manuscript.upsert({
    where: {
      journalId_manuscriptId: {
        journalId: journal.id,
        manuscriptId: "26-JEA-0001",
      },
    },
    update: {
      status: "UNDER_REVIEW",
      handlingEditorId: managingEditor.id,
      createdById: authorUser.id,
    },
    create: {
      journalId: journal.id,
      manuscriptId: "26-JEA-0001",
      submissionDate: new Date("2026-07-01T10:00:00Z"),
      title: "Digital Trade Openness and Small Economy Growth",
      abstract:
        "This development seed manuscript demonstrates a complete editorial workflow with authors, versioning, reviewer assignment, communication records, and deadline tracking for a small academic journal economy case study.",
      articleTypeId: articleType.id,
      language: "en",
      status: "UNDER_REVIEW",
      handlingEditorId: managingEditor.id,
      createdById: authorUser.id,
      authors: {
        create: [
          {
            authorId: author.id,
            authorOrder: 1,
            authorRole: "Corresponding Author",
            isCorresponding: true,
            affiliation: "University of Pristina",
          },
          {
            authorId: coauthor.id,
            authorOrder: 2,
            authorRole: "Co-author",
            isCorresponding: false,
            affiliation: "University of Tirana",
          },
        ],
      },
    },
  });

  const version = await prisma.manuscriptVersion.upsert({
    where: { versionId: "26-JEA-0001-001" },
    update: {
      status: "UNDER_REVIEW",
      lockedAt: new Date(),
    },
    create: {
      manuscriptId: manuscript.id,
      versionNumber: 1,
      versionId: "26-JEA-0001-001",
      titleSnapshot: manuscript.title,
      abstractSnapshot: manuscript.abstract,
      status: "UNDER_REVIEW",
      submittedAt: manuscript.submissionDate ?? new Date(),
      submittedById: authorUser.id,
      lockedAt: new Date(),
      metadataSnapshot: { seed: true, keywords: ["trade", "growth"] },
    },
  });

  await prisma.manuscript.update({
    where: { id: manuscript.id },
    data: { currentVersionId: version.id, correspondingAuthorId: author.id },
  });

  await prisma.reviewerAssignment.upsert({
    where: { assignmentId: "26-JEA-0001-001-REV01" },
    update: {
      reviewerId: reviewer.id,
      handlingEditorId: managingEditor.id,
      status: "OVERDUE",
      active: true,
    },
    create: {
      assignmentId: "26-JEA-0001-001-REV01",
      manuscriptId: manuscript.id,
      versionId: version.id,
      reviewerId: reviewer.id,
      reviewerName: reviewer.name,
      handlingEditorId: managingEditor.id,
      invitationSentAt: new Date("2026-07-02T09:00:00Z"),
      invitationResponseDueAt: new Date("2026-07-09T09:00:00Z"),
      invitationResponse: "ACCEPTED",
      invitationResponseAt: new Date("2026-07-03T12:00:00Z"),
      reviewDueAt: new Date("2026-07-10T23:59:00Z"),
      status: "OVERDUE",
      reminderCount: 2,
      lastReminderAt: new Date("2026-07-17T09:00:00Z"),
      confidentialityAgreementAccepted: true,
    },
  });

  const templateVariables = [
    "journalName",
    "manuscriptId",
    "versionId",
    "manuscriptTitle",
    "correspondingAuthorName",
    "reviewerName",
    "handlingEditorName",
    "reviewDueDate",
    "revisionDueDate",
    "decision",
    "platformUrl",
  ];
  for (const [communicationType, subjectTemplate] of [
    [
      "Submission Acknowledgement",
      "Submission Acknowledgement - {{manuscriptId}}",
    ],
    ["Reviewer Invitation", "Reviewer Invitation - {{manuscriptId}}"],
    ["Reviewer Reminder", "Reviewer Reminder - {{manuscriptId}}"],
    ["Final Decision", "Final Decision - {{manuscriptId}}"],
  ] as const) {
    await prisma.emailTemplate.upsert({
      where: {
        journalId_communicationType_language_version: {
          journalId: journal.id,
          communicationType,
          language: "en",
          version: 1,
        },
      },
      update: {},
      create: {
        journalId: journal.id,
        templateName: communicationType,
        communicationType,
        subjectTemplate,
        htmlBody:
          "<p>Dear {{authorName}}{{reviewerName}},</p><p>{{manuscriptTitle}}</p><p>Please visit {{platformUrl}}.</p>",
        plainTextBody:
          "Dear {{authorName}}{{reviewerName}},\n\n{{manuscriptTitle}}\n\nPlease visit {{platformUrl}}.",
        availableVariables: templateVariables,
      },
    });
  }

  for (const [name, category, offsetDays, relativeTo, recipients] of [
    ["Review due in seven days", "review", -7, "reviewDueAt", ["Reviewer"]],
    ["Review due in three days", "review", -3, "reviewDueAt", ["Reviewer"]],
    [
      "Review due today",
      "review",
      0,
      "reviewDueAt",
      ["Reviewer", "Handling Editor"],
    ],
    [
      "Review three days overdue",
      "review",
      3,
      "reviewDueAt",
      ["Reviewer", "Handling Editor"],
    ],
    [
      "Revision due in seven days",
      "revision",
      -7,
      "revisionDueAt",
      ["Corresponding Author"],
    ],
    [
      "Invitation response overdue alert",
      "invitation",
      1,
      "invitationResponseDueAt",
      ["Handling Editor"],
    ],
  ] as const) {
    await prisma.reminderRule.upsert({
      where: {
        journalId_category_offsetDays_relativeTo: {
          journalId: journal.id,
          category,
          offsetDays,
          relativeTo,
        },
      },
      update: {},
      create: {
        journalId: journal.id,
        name,
        category,
        offsetDays,
        relativeTo,
        recipientTypes: recipients,
      },
    });
  }

  await prisma.systemSetting.upsert({
    where: { key: "defaultManuscriptStatuses" },
    update: {},
    create: {
      key: "defaultManuscriptStatuses",
      value: [
        "Draft",
        "Submitted",
        "Administrative Check",
        "Under Review",
        "Awaiting Editorial Decision",
        "Accepted",
        "Published",
      ],
    },
  });
}

main()
  .finally(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    process.exit(1);
  });
