import { ForbiddenException } from "@nestjs/common";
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
});
