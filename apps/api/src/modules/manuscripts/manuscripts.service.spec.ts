import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import {
  ManuscriptsService,
  redactManuscriptForAuthor,
  redactManuscriptForBlindReviewer,
} from "./manuscripts.service";

describe("redactManuscriptForAuthor", () => {
  it("removes reviewer identity, internal notes, and editor-only communications", () => {
    const redacted = redactManuscriptForAuthor({
      id: "m1",
      internalNotes: "editor-only",
      reviewerAssignments: [
        {
          reviewerName: "Hidden Reviewer",
          reviewer: { email: "reviewer@example.org" },
        },
      ],
      communications: [
        { recipientType: "Authors", subject: "Decision" },
        { recipientType: "Reviewer", subject: "Review invitation" },
      ],
      decisions: [
        {
          decisionLetter: "Minor revision",
          includedReviewerComments: { confidential: "do not show" },
          excludedConfidentialComments: true,
          notes: "editor note",
        },
      ],
    });

    expect(redacted.reviewerAssignments).toEqual([]);
    expect(redacted.internalNotes).toBeNull();
    expect(redacted.communications).toEqual([
      { recipientType: "Authors", subject: "Decision" },
    ]);
    expect(redacted.decisions[0].includedReviewerComments).toBeNull();
    expect(redacted.decisions[0].notes).toBeNull();
  });
});

describe("redactManuscriptForBlindReviewer", () => {
  it("removes author, peer-reviewer, decision, and communication identities", () => {
    const redacted = redactManuscriptForBlindReviewer({
      id: "m1",
      authors: [{ author: { fullName: "Hidden Author" } }],
      correspondingAuthorId: "author-1",
      createdById: "user-1",
      updatedById: "user-1",
      internalNotes: "editor-only",
      reviewerAssignments: [{ reviewerName: "Other Reviewer" }],
      communications: [{ recipientType: "Authors", subject: "Private" }],
      decisions: [
        {
          includedReviewerComments: null,
          excludedConfidentialComments: true,
          notes: "editor note",
        },
      ],
      statusHistory: [{ changedById: "editor-1" }],
    });

    expect(redacted.authors).toEqual([]);
    expect(redacted.correspondingAuthorId).toBeNull();
    expect(redacted.reviewerAssignments).toEqual([]);
    expect(redacted.decisions).toEqual([]);
    expect(redacted.communications).toEqual([]);
    expect(redacted.statusHistory).toEqual([]);
  });
});

describe("ManuscriptsService authorization", () => {
  function service(prisma: Record<string, unknown>) {
    return new ManuscriptsService(
      prisma as never,
      { log: jest.fn() } as never,
      { logSystemEmail: jest.fn() } as never,
      { apply: jest.fn(), execute: jest.fn() } as never,
      { dispatch: jest.fn() } as never,
    );
  }

  it("accepts an active global Author assignment as journal membership", async () => {
    const findFirst = jest.fn().mockResolvedValue({ id: "assignment-1" });
    const manuscripts = service({});
    const assertMembership = (
      manuscripts as unknown as {
        assertJournalMembership: (
          tx: unknown,
          userId: string,
          journalId: string,
        ) => Promise<void>;
      }
    ).assertJournalMembership.bind(manuscripts);

    await expect(
      assertMembership({ userRole: { findFirst } }, "user-1", "journal-1"),
    ).resolves.toBeUndefined();
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        userId: "user-1",
        active: true,
        OR: [{ journalId: "journal-1" }, { journalId: null }],
        role: {
          active: true,
          permissions: {
            some: {
              permission: { key: PERMISSIONS.manuscriptsCreate },
            },
          },
        },
      },
    });
  });

  it("rejects users without an active author-capable journal assignment", async () => {
    const manuscripts = service({});
    const assertMembership = (
      manuscripts as unknown as {
        assertJournalMembership: (
          tx: unknown,
          userId: string,
          journalId: string,
        ) => Promise<void>;
      }
    ).assertJournalMembership.bind(manuscripts);

    await expect(
      assertMembership(
        { userRole: { findFirst: jest.fn().mockResolvedValue(null) } },
        "user-1",
        "journal-1",
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("keeps a multi-role user blind while the Reviewer workspace is active", async () => {
    const manuscript = {
      id: "manuscript-1",
      journalId: "journal-1",
      createdById: "author-user",
      correspondingAuthorId: "author-1",
      updatedById: "editor-user",
      internalNotes: "editor-only",
      journal: { reviewModel: "DOUBLE_BLIND" },
      authors: [{ author: { userId: "author-user", fullName: "Hidden" } }],
      editorAssignments: [],
      reviewerAssignments: [
        {
          active: true,
          invitationResponse: "ACCEPTED",
          confidentialityAgreementAccepted: true,
          reviewerName: "Current Reviewer",
          reviewer: { userId: "reviewer-user" },
        },
      ],
      decisions: [],
      communications: [],
      statusHistory: [],
    };
    const manuscripts = service({
      manuscript: {
        findUniqueOrThrow: jest.fn().mockResolvedValue(manuscript),
      },
    });

    const result = (await manuscripts.findOne("manuscript-1", {
      sub: "reviewer-user",
      email: "reviewer@example.org",
      sessionId: "session-1",
      permissions: [
        PERMISSIONS.manuscriptsReadAssigned,
        PERMISSIONS.manuscriptsReadAll,
      ],
      roleKeys: [ROLE_KEYS.reviewer],
      activeRoleKey: ROLE_KEYS.reviewer,
      journalIds: ["journal-1"],
    })) as Record<string, unknown>;

    expect(result.authors).toEqual([]);
    expect(result.reviewerAssignments).toEqual([]);
    expect(result.createdById).toBeNull();
  });

  it("stores manuscript snapshots without overwriting an existing Author profile", async () => {
    const tx = {
      manuscriptAuthor: {
        deleteMany: jest.fn(),
        create: jest.fn(),
      },
      author: {
        upsert: jest.fn().mockResolvedValue({ id: "author-2" }),
      },
      manuscript: { update: jest.fn() },
    };
    const manuscripts = service({});
    const replaceAuthors = (
      manuscripts as unknown as {
        replaceAuthors: (
          tx: unknown,
          manuscriptId: string,
          authors: unknown[],
          final: boolean,
        ) => Promise<void>;
      }
    ).replaceAuthors.bind(manuscripts);

    await replaceAuthors(
      tx,
      "manuscript-1",
      [
        {
          firstName: "Submitted",
          lastName: "Snapshot",
          email: "existing@example.org",
          institution: "Submission University",
          country: "Kosovo",
          authorOrder: 1,
          role: "Corresponding Author",
          isCorresponding: true,
        },
      ],
      true,
    );

    expect(tx.author.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: "existing@example.org" },
        update: {},
      }),
    );
    expect(tx.manuscriptAuthor.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        firstNameSnapshot: "Submitted",
        lastNameSnapshot: "Snapshot",
        emailSnapshot: "existing@example.org",
        institutionSnapshot: "Submission University",
      }),
    });
  });
});

describe("ManuscriptsService JEL validation", () => {
  const knownLevels = new Map([
    ["A", 1],
    ["A1", 2],
    ["A10", 3],
    ["B21", 3],
    ["C38", 3],
    ["D10", 3],
    ["E10", 3],
    ["F30", 3],
  ]);

  function setup() {
    const tx = {
      jelCode: {
        findMany: jest.fn(
          async ({ where }: { where: { code: { in: string[] } } }) =>
            where.code.in.flatMap((code) => {
              const level = knownLevels.get(code);
              return level ? [{ id: `id-${code}`, code, level }] : [];
            }),
        ),
      },
      manuscriptJelCode: {
        deleteMany: jest.fn(),
        create: jest.fn(),
      },
    };
    const manuscripts = new ManuscriptsService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const replace = (
      manuscripts as unknown as {
        replaceJelCodes: (
          client: unknown,
          manuscriptId: string,
          codes: string[],
          final?: boolean,
        ) => Promise<string[]>;
      }
    ).replaceJelCodes.bind(manuscripts);
    return { replace, tx };
  }

  it.each([{ codes: [] as string[] }, { codes: ["A10"] }])(
    "allows $codes while saving a draft",
    async ({ codes }) => {
      const { replace, tx } = setup();
      await expect(replace(tx, "manuscript-1", codes)).resolves.toEqual(codes);
    },
  );

  it.each([
    ["A10", "B21"],
    ["A10", "B21", "C38"],
    ["A10", "B21", "C38", "D10"],
    ["A10", "B21", "C38", "D10", "E10"],
  ])("accepts 2-5 valid leaf codes", async (...codes) => {
    const { replace, tx } = setup();
    await expect(replace(tx, "manuscript-1", codes, true)).resolves.toEqual(
      codes,
    );
  });

  it.each([
    [["A10"], "Select at least two JEL codes"],
    [
      ["A10", "B21", "C38", "D10", "E10", "F30"],
      "Select no more than five JEL codes",
    ],
    [["A10", "a10"], "Duplicate JEL codes"],
    [["A"], "Only level 3 JEL codes"],
    [["A1"], "Only level 3 JEL codes"],
    [["Q99"], "Unknown or outdated JEL code"],
  ])("rejects invalid final selection %j", async (codes, message) => {
    const { replace, tx } = setup();
    await expect(replace(tx, "manuscript-1", codes, true)).rejects.toThrow(
      message,
    );
  });

  it("reports final-submission JEL errors in the field error payload", () => {
    const manuscripts = new ManuscriptsService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const validate = (
      manuscripts as unknown as {
        validateFinalSubmission: (manuscript: unknown) => void;
      }
    ).validateFinalSubmission.bind(manuscripts);

    expect(() =>
      validate({
        title: "A sufficiently complete title",
        abstract: "A".repeat(120),
        currentVersionId: "version-1",
        ethicalDeclarations: "Declared",
        conflictOfInterest: "None",
        dataAvailability: "Available",
        originalityConfirmed: true,
        notUnderReviewElsewhere: true,
        authors: [
          {
            authorOrder: 1,
            isCorresponding: true,
            author: { email: "author@example.org" },
          },
        ],
        jelCodes: [{ jelCode: { code: "A10", level: 3 } }],
        files: [
          {
            category: "ANONYMOUS_MANUSCRIPT",
            active: true,
            versionId: "version-1",
            processingStatus: "UPLOADED",
          },
          {
            category: "TITLE_PAGE",
            active: true,
            versionId: "version-1",
            processingStatus: "UPLOADED",
          },
        ],
      }),
    ).toThrow(BadRequestException);
    try {
      validate({
        title: "A sufficiently complete title",
        abstract: "A".repeat(120),
        currentVersionId: "version-1",
        ethicalDeclarations: "Declared",
        conflictOfInterest: "None",
        dataAvailability: "Available",
        originalityConfirmed: true,
        notUnderReviewElsewhere: true,
        authors: [
          {
            authorOrder: 1,
            isCorresponding: true,
            author: { email: "author@example.org" },
          },
        ],
        jelCodes: [{ jelCode: { code: "A10", level: 3 } }],
        files: [],
      });
    } catch (error) {
      expect((error as BadRequestException).getResponse()).toEqual(
        expect.objectContaining({
          errors: expect.objectContaining({
            jelCodes: ["Select at least two JEL codes."],
          }),
        }),
      );
    }
  });

  it("does not count incomplete upload metadata as a submitted file", () => {
    const manuscripts = new ManuscriptsService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const validate = (
      manuscripts as unknown as {
        validateFinalSubmission: (manuscript: unknown) => void;
      }
    ).validateFinalSubmission.bind(manuscripts);
    const manuscript = {
      title: "A sufficiently complete manuscript title",
      abstract: "A".repeat(120),
      currentVersionId: "version-1",
      ethicalDeclarations: "Declared",
      conflictOfInterest: "None",
      dataAvailability: "Available",
      originalityConfirmed: true,
      notUnderReviewElsewhere: true,
      authors: [
        {
          authorOrder: 1,
          isCorresponding: true,
          emailSnapshot: "author@example.org",
          author: { email: "author@example.org" },
        },
      ],
      jelCodes: [
        { jelCode: { code: "A10", level: 3 } },
        { jelCode: { code: "B21", level: 3 } },
      ],
      files: [
        {
          category: "ANONYMOUS_MANUSCRIPT",
          active: true,
          versionId: "version-1",
          processingStatus: "PENDING_UPLOAD",
        },
        {
          category: "TITLE_PAGE",
          active: true,
          versionId: "version-1",
          processingStatus: "PENDING_UPLOAD",
        },
      ],
    };

    expect(() => validate(manuscript)).toThrow(BadRequestException);
    try {
      validate(manuscript);
    } catch (error) {
      expect((error as BadRequestException).getResponse()).toEqual(
        expect.objectContaining({
          errors: expect.objectContaining({
            anonymousManuscript: expect.any(Array),
            titlePage: expect.any(Array),
          }),
        }),
      );
    }
  });
});
