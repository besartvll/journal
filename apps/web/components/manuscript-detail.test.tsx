import { editorialActionMode } from "./manuscript-detail";
import { formatStatus, formatSubmissionStatus } from "./workflow-queue";

describe("Managing Editor workflow presentation", () => {
  it.each([
    ["SUBMITTED", "Submitted"],
    ["RETURNED_FOR_TECHNICAL_CORRECTIONS", "Returned for correction"],
    ["AWAITING_EDITOR_ASSIGNMENT", "Screening passed"],
    ["EDITOR_ASSIGNED", "Handling Editor assigned"],
    ["UNDER_REVIEW", "Under Review"],
  ])("labels %s as %s", (status, label) => {
    expect(formatStatus(status)).toBe(label);
  });

  it("distinguishes a corrected submission by its version number", () => {
    expect(formatSubmissionStatus("SUBMITTED", 2)).toBe("Resubmitted");
    expect(formatSubmissionStatus("SUBMITTED", 1)).toBe("Submitted");
  });

  it("exposes screening for an authorized submitted manuscript", () => {
    expect(editorialActionMode("SUBMITTED", true, true, false)).toBe("screen");
  });

  it("exposes assignment only after screening passes", () => {
    expect(
      editorialActionMode("AWAITING_EDITOR_ASSIGNMENT", true, true, false),
    ).toBe("assign");
  });

  it("does not expose controls to an unauthorized role", () => {
    expect(editorialActionMode("SUBMITTED", false, false, false)).toBe(
      "read-only",
    );
  });

  it("hides screening controls after an active assignment exists", () => {
    expect(
      editorialActionMode("AWAITING_EDITOR_ASSIGNMENT", true, true, true),
    ).toBe("active-assignment");
  });
});
