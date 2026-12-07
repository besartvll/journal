import { buildRevisionSubmittedEmail } from "./revision-submitted-email";

describe("Revision submitted email", () => {
  const input = {
    journal: { name: "Journal of Applied Research", shortName: "JAR" },
    manuscriptReference: "TEST-001",
    manuscriptTitle: "Research <title>",
    versionCode: "TEST-001-002",
    versionNumber: 2,
  };

  it("reports reviewer selection without claiming review has started", () => {
    const email = buildRevisionSubmittedEmail({
      ...input,
      status: "REVIEWER_SELECTION",
    });
    expect(email.text).toContain("Status: Reviewer selection");
    expect(email.text).toContain("select any additional reviewers required");
    expect(email.text).not.toContain("Status: Under review");
    expect(email.html).toContain("Journal of Applied Research (JAR)");
    expect(email.html).toContain("Research &lt;title&gt;");
    expect(email.text).not.toContain("Journal of Economy and its Applications");
  });

  it("reports active review when the recorded state is under review", () => {
    const email = buildRevisionSubmittedEmail({
      ...input,
      status: "UNDER_REVIEW",
    });
    expect(email.text).toContain("Status: Under review");
    expect(email.text).toContain("monitor the progress of the re-review");
    expect(email.text).not.toContain(
      "select any additional reviewers required",
    );
  });
});
