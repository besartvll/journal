import {
  canTransition,
  formatManuscriptId,
  formatReviewerAssignmentId,
  formatVersionId,
  PHASE_2_TRANSITIONS,
  PHASE_2_WORKFLOW_ACTIONS,
} from "./workflow";
import { validateAuthorOrdering } from "./schemas";

describe("shared workflow rules", () => {
  it("formats manuscript, version, and assignment identifiers", () => {
    const manuscriptId = formatManuscriptId(2026, "jea", 1);
    expect(manuscriptId).toBe("26-JEA-0001");
    expect(formatVersionId(manuscriptId, 2)).toBe("26-JEA-0001-002");
    expect(formatReviewerAssignmentId("26-JEA-0001-001", 1)).toBe(
      "26-JEA-0001-001-REV01",
    );
  });

  it("enforces exactly one corresponding author and sequential order", () => {
    expect(() =>
      validateAuthorOrdering([
        { email: "a@example.org", authorOrder: 1, isCorresponding: true },
        { email: "b@example.org", authorOrder: 2, isCorresponding: false },
      ]),
    ).not.toThrow();
  });

  it("rejects invalid status transitions", () => {
    expect(canTransition("Submitted", "Published")).toBe(false);
    expect(canTransition("Submitted", "Administrative Check")).toBe(true);
  });

  it("defines every Phase 2 transition as an explicit action", () => {
    expect(Object.keys(PHASE_2_TRANSITIONS).sort()).toEqual(
      Object.values(PHASE_2_WORKFLOW_ACTIONS).sort(),
    );
    expect(PHASE_2_TRANSITIONS.SUBMIT_MANUSCRIPT).toMatchObject({
      from: ["DRAFT", "RETURNED_FOR_TECHNICAL_CORRECTIONS"],
      to: "SUBMITTED",
      roles: ["REGISTERED_USER", "AUTHOR"],
    });
    expect(PHASE_2_TRANSITIONS.COMPLETE_REVIEWS.to).toBe("REVIEWS_COMPLETED");
  });
});
