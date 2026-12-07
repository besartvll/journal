import { buildReviewerReminderEmail } from "./reviewer-reminder-email";

describe("Reviewer reminder email", () => {
  const input = {
    journal: { name: "Journal of Applied Research", shortName: "JAR" },
    recipientName: "Test Reviewer",
    manuscriptReference: "TEST-001",
    manuscriptTitle: "Research <title>",
  };

  it("includes manuscript details and dynamic journal identity", () => {
    const email = buildReviewerReminderEmail({
      ...input,
      dueDate: "2027-01-15",
    });
    expect(email.text).toContain("Dear Test Reviewer,");
    expect(email.text).toContain("Manuscript ID: TEST-001");
    expect(email.text).toContain("Review deadline: 2027-01-15");
    expect(email.html).toContain("Journal of Applied Research (JAR)");
    expect(email.html).toContain("Research &lt;title&gt;");
    expect(email.text).not.toContain("Journal of Economy and its Applications");
  });

  it("handles a missing deadline without exposing undefined", () => {
    const email = buildReviewerReminderEmail({ ...input, dueDate: null });
    expect(email.text).toContain(
      "check your Reviewer workspace for the review deadline",
    );
    expect(email.text).not.toContain("undefined");
    expect(email.text).not.toContain("Review deadline: null");
  });

  it("does not claim that an overdue deadline is approaching", () => {
    const email = buildReviewerReminderEmail({
      ...input,
      dueDate: "2020-01-01",
    });
    expect(email.text).toContain("Review deadline: 2020-01-01");
    expect(email.text).not.toMatch(/approaching|due soon/i);
  });
});
