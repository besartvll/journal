import { PrismaClient, User } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { config as loadEnv } from "dotenv";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  PERMISSIONS,
  ROLE_DEFINITIONS,
  ROLE_KEYS,
  ROLE_PERMISSION_MATRIX,
  type RoleKey,
} from "@jms/shared";
import * as argon2 from "argon2";
import { parseJelClassificationXml } from "../src/jel-classification";
import { seedJelCodes } from "../src/jel-seed";

loadEnv({ path: resolve(__dirname, "../../../.env") });

if (process.env.NODE_ENV === "production") {
  throw new Error("Development seed is disabled in production.");
}

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not configured.");
}

const adapter = new PrismaPg({
  connectionString: databaseUrl,
});

const prisma = new PrismaClient({ adapter });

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

  await prisma.role.updateMany({
    where: { key: { notIn: Object.values(ROLE_KEYS) } },
    data: { active: false },
  });

  for (const [roleKey, permissions] of Object.entries(
    ROLE_PERMISSION_MATRIX,
  ) as Array<[RoleKey, (typeof ROLE_PERMISSION_MATRIX)[RoleKey]]>) {
    const definition = ROLE_DEFINITIONS[roleKey];
    const role = await prisma.role.upsert({
      where: { key: roleKey },
      update: { name: definition.label, active: true, systemRole: true },
      create: {
        key: roleKey,
        name: definition.label,
        active: true,
        systemRole: true,
      },
    });
    await prisma.rolePermission.deleteMany({
      where: {
        roleId: role.id,
        permission: { key: { notIn: permissions } },
      },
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

  const jelXml = await readFile(
    resolve(__dirname, "../data/jel-classification.xml"),
    "utf8",
  );
  await seedJelCodes(prisma, parseJelClassificationXml(jelXml));

  const seedUsers = [
    {
      email: "admin@example.org",
      firstName: "System",
      lastName: "Administrator",
      fullName: "System Administrator",
      roleKey: ROLE_KEYS.systemAdministrator,
      institution: "JEA",
    },
    {
      email: "editor.in.chief@example.org",
      firstName: "Elira",
      lastName: "Chief",
      fullName: "Elira Chief",
      roleKey: ROLE_KEYS.editorInChief,
      institution: "JEA",
    },
    {
      email: "managing.editor@example.org",
      firstName: "Mira",
      lastName: "Editor",
      fullName: "Mira Editor",
      roleKey: ROLE_KEYS.managingEditor,
      institution: "JEA",
    },
    {
      email: "handling.editor@example.org",
      firstName: "Ibrahim",
      lastName: "Hoxha",
      fullName: "Ibrahim Hoxha",
      roleKey: ROLE_KEYS.handlingEditor,
      institution: "JEA",
    },
    {
      email: "reviewer@example.org",
      firstName: "Lena",
      lastName: "Reviewer",
      fullName: "Dr. Lena Reviewer",
      roleKey: ROLE_KEYS.reviewer,
      institution: "London School of Economics",
    },
    {
      email: "reviewer2@example.org",
      firstName: "Daniel",
      lastName: "Meyer",
      fullName: "Dr. Daniel Meyer",
      roleKey: ROLE_KEYS.reviewer,
      institution: "University of Mannheim",
    },
    {
      email: "reviewer3@example.org",
      firstName: "Elena",
      lastName: "Rossi",
      fullName: "Dr. Elena Rossi",
      roleKey: ROLE_KEYS.reviewer,
      institution: "University of Bologna",
    },
    {
      email: "reviewer4@example.org",
      firstName: "Arben",
      lastName: "Berisha",
      fullName: "Dr. Arben Berisha",
      roleKey: ROLE_KEYS.reviewer,
      institution: "University of Pristina",
    },
    {
      email: "author@example.org",
      firstName: "Arta",
      lastName: "Krasniqi",
      fullName: "Arta Krasniqi",
      roleKey: ROLE_KEYS.author,
      institution: "University of Pristina",
    },
    {
      email: "production.editor@example.org",
      firstName: "Drita",
      lastName: "Production",
      fullName: "Drita Production",
      roleKey: ROLE_KEYS.productionEditor,
      institution: "JEA",
    },
    {
      email: "auditor@example.org",
      firstName: "Rinor",
      lastName: "Auditor",
      fullName: "Rinor Auditor",
      roleKey: ROLE_KEYS.readOnlyAuditor,
      institution: "JEA",
    },
    {
      email: "multi.role@example.org",
      firstName: "Mira",
      lastName: "Workspace",
      fullName: "Mira Workspace",
      roleKey: ROLE_KEYS.author,
      institution: "University of Pristina",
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
      where: { key: entry.roleKey },
    });

    if (entry.roleKey === ROLE_KEYS.systemAdministrator) {
      const globalAssignment = await prisma.userRole.findFirst({
        where: {
          userId: user.id,
          roleId: role.id,
          journalId: null,
        },
      });

      if (globalAssignment) {
        await prisma.userRole.update({
          where: { id: globalAssignment.id },
          data: { active: true, primary: true },
        });
      } else {
        await prisma.userRole.create({
          data: {
            userId: user.id,
            roleId: role.id,
            journalId: null,
            active: true,
            primary: true,
          },
        });
      }

      await prisma.userRole.updateMany({
        where: {
          userId: user.id,
          roleId: role.id,
          journalId: { not: null },
        },
        data: {
          active: false,
          primary: false,
        },
      });

      continue;
    }

    await prisma.userRole.upsert({
      where: {
        userId_roleId_journalId: {
          userId: user.id,
          roleId: role.id,
          journalId: journal.id,
        },
      },
      update: { active: true, primary: true },
      create: {
        userId: user.id,
        roleId: role.id,
        journalId: journal.id,
        active: true,
        primary: true,
      },
    });
  }

  const multiRoleUser = users.get("multi.role@example.org")!;

  const registeredUserRole = await prisma.role.findUniqueOrThrow({
    where: { key: ROLE_KEYS.registeredUser },
  });

  const allUsers = await prisma.user.findMany({
    select: { id: true },
  });

  for (const user of allUsers) {
    const existingRegisteredUserAssignment = await prisma.userRole.findFirst({
      where: {
        userId: user.id,
        roleId: registeredUserRole.id,
        journalId: null,
      },
    });

    const existingPrimaryAssignment = await prisma.userRole.findFirst({
      where: {
        userId: user.id,
        active: true,
        primary: true,
      },
      select: {
        id: true,
      },
    });

    if (existingRegisteredUserAssignment) {
      await prisma.userRole.update({
        where: {
          id: existingRegisteredUserAssignment.id,
        },
        data: {
          active: true,
          primary:
            !existingPrimaryAssignment ||
            existingPrimaryAssignment.id ===
              existingRegisteredUserAssignment.id,
        },
      });
    } else {
      await prisma.userRole.create({
        data: {
          userId: user.id,
          roleId: registeredUserRole.id,
          journalId: null,
          active: true,
          primary: !existingPrimaryAssignment,
        },
      });
    }
  }

  const reviewerRole = await prisma.role.findUniqueOrThrow({
    where: { key: ROLE_KEYS.reviewer },
  });
  await prisma.userRole.upsert({
    where: {
      userId_roleId_journalId: {
        userId: multiRoleUser.id,
        roleId: reviewerRole.id,
        journalId: journal.id,
      },
    },
    update: { active: true, primary: false },
    create: {
      userId: multiRoleUser.id,
      roleId: reviewerRole.id,
      journalId: journal.id,
      active: true,
      primary: false,
    },
  });

  const managingEditor = users.get("managing.editor@example.org")!;
  const handlingEditor = users.get("handling.editor@example.org")!;
  const authorUser = users.get("author@example.org")!;
  const reviewerUser = users.get("reviewer@example.org")!;
  const reviewer2User = users.get("reviewer2@example.org")!;
  const reviewer3User = users.get("reviewer3@example.org")!;
  const reviewer4User = users.get("reviewer4@example.org")!;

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

  await prisma.reviewer.upsert({
    where: { email: "reviewer2@example.org" },
    update: {
      userId: reviewer2User.id,
      active: true,
    },
    create: {
      userId: reviewer2User.id,
      name: "Dr. Daniel Meyer",
      email: "reviewer2@example.org",
      institution: "University of Mannheim",
      country: "Germany",
      expertise: ["international economics", "trade economics", "econometrics"],
      keywords: [
        "international trade",
        "exports",
        "imports",
        "economic growth",
      ],
      maximumActiveReviews: 4,
      currentActiveReviews: 0,
      invitationAcceptanceRate: 88.0,
      onTimeReviewRate: 94.0,
      totalReviewsCompleted: 31,
      reviewerRating: 4.8,
      active: true,
    },
  });

  await prisma.reviewer.upsert({
    where: { email: "reviewer3@example.org" },
    update: {
      userId: reviewer3User.id,
      active: true,
    },
    create: {
      userId: reviewer3User.id,
      name: "Dr. Elena Rossi",
      email: "reviewer3@example.org",
      institution: "University of Bologna",
      country: "Italy",
      expertise: [
        "development economics",
        "public economics",
        "labour economics",
      ],
      keywords: [
        "economic development",
        "institutions",
        "employment",
        "productivity",
      ],
      maximumActiveReviews: 3,
      currentActiveReviews: 0,
      invitationAcceptanceRate: 76.0,
      onTimeReviewRate: 86.0,
      totalReviewsCompleted: 18,
      reviewerRating: 4.4,
      active: true,
    },
  });

  await prisma.reviewer.upsert({
    where: { email: "reviewer4@example.org" },
    update: {
      userId: reviewer4User.id,
      active: true,
    },
    create: {
      userId: reviewer4User.id,
      name: "Dr. Arben Berisha",
      email: "reviewer4@example.org",
      institution: "University of Pristina",
      country: "Kosovo",
      expertise: [
        "macroeconomics",
        "financial economics",
        "European integration",
      ],
      keywords: [
        "inflation",
        "financial markets",
        "Western Balkans",
        "European Union",
      ],
      maximumActiveReviews: 5,
      currentActiveReviews: 0,
      invitationAcceptanceRate: 91.0,
      onTimeReviewRate: 89.0,
      totalReviewsCompleted: 27,
      reviewerRating: 4.6,
      active: true,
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
      handlingEditorId: handlingEditor.id,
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
      handlingEditorId: handlingEditor.id,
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
    data: {
      currentVersionId: version.id,
      correspondingAuthorId: author.id,
      handlingEditorId: handlingEditor.id,
    },
  });

  const currentEditorAssignment = await prisma.editorAssignment.findFirst({
    where: {
      manuscriptId: manuscript.id,
      assignmentRole: "HANDLING_EDITOR",
      active: true,
    },
  });
  if (currentEditorAssignment) {
    await prisma.editorAssignment.update({
      where: { id: currentEditorAssignment.id },
      data: { editorId: handlingEditor.id, assignedById: managingEditor.id },
    });
  } else {
    await prisma.editorAssignment.create({
      data: {
        manuscriptId: manuscript.id,
        editorId: handlingEditor.id,
        assignmentRole: "HANDLING_EDITOR",
        assignedById: managingEditor.id,
        notes: "Development seed Handling Editor assignment",
      },
    });
  }

  const reviewRound = await prisma.reviewRound.upsert({
    where: {
      manuscriptId_roundNumber: {
        manuscriptId: manuscript.id,
        roundNumber: 1,
      },
    },
    update: {
      versionId: version.id,
      status: "UNDER_REVIEW",
      requiredReviewCount: 1,
      createdById: handlingEditor.id,
      startedAt: new Date("2026-07-03T12:00:00Z"),
    },
    create: {
      manuscriptId: manuscript.id,
      versionId: version.id,
      roundNumber: 1,
      status: "UNDER_REVIEW",
      requiredReviewCount: 1,
      createdById: handlingEditor.id,
      startedAt: new Date("2026-07-03T12:00:00Z"),
    },
  });

  await prisma.reviewerAssignment.upsert({
    where: { assignmentId: "26-JEA-0001-001-REV01" },
    update: {
      reviewerId: reviewer.id,
      reviewRoundId: reviewRound.id,
      handlingEditorId: handlingEditor.id,
      status: "OVERDUE",
      active: true,
    },
    create: {
      assignmentId: "26-JEA-0001-001-REV01",
      manuscriptId: manuscript.id,
      versionId: version.id,
      reviewRoundId: reviewRound.id,
      reviewerId: reviewer.id,
      reviewerName: reviewer.name,
      handlingEditorId: handlingEditor.id,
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
        recipientTypes: [...recipients],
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
