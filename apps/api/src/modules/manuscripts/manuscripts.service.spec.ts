import { redactManuscriptForAuthor } from "./manuscripts.service";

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
