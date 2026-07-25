import {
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
