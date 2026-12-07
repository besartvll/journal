import { buildReviewDeadlineReminderEmail } from "./review-deadline-reminder-email";

describe("Review deadline reminder email", () => {
  it("renders the actual journal identity and preserves reminder instructions", () => {
    const email = buildReviewDeadlineReminderEmail({
      journal: { name: "Journal of Applied Research", shortName: "JAR" },
      recipientName: "Test Reviewer",
      manuscriptReference: "TEST-001",
      manuscriptTitle: "Research <title> & methods",
      dueDate: "15 January 2027",
    });

    expect(email.subject).toBe(
      "Review Deadline Reminder - Manuscript TEST-001",
    );
    expect(email.text).toContain("Dear Test Reviewer,");
    expect(email.text).toContain("Review deadline: 15 January 2027");
    expect(email.text).toContain("deadline-extension request");
    expect(email.html).toContain("PEER REVIEW");
    expect(email.html).toContain("Research &lt;title&gt; &amp; methods");
    expect(email.html).toContain("Journal of Applied Research (JAR)");
    expect(email.text).toContain("ILIRIAS Management System");
    expect(email.text).not.toContain("JEA");
  });
});
