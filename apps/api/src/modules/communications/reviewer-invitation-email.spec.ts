import { buildReviewerInvitationEmail } from "./reviewer-invitation-email";

describe("Reviewer invitation email", () => {
  const input = {
    journal: { name: "Journal of Applied Research", shortName: "JAR" },
    recipientName: "Test Reviewer",
    manuscriptReference: "TEST-001",
    manuscriptTitle: "Research <title>",
  };

  it("uses journal identity and retains invitation conditions", () => {
    const email = buildReviewerInvitationEmail({
      ...input,
      responseDueDate: "15 January 2027",
    });
    expect(email.title).toContain("Journal of Applied Research");
    expect(email.body).toContain("Dear Test Reviewer,");
    expect(email.body).toContain("accept or decline");
    expect(email.body).toContain("15 January 2027");
    expect(email.body).toContain("no conflict of interest");
    expect(email.body).toContain("confidentiality");
    expect(email.htmlBody).toContain("Research &lt;title&gt;");
    expect(email.htmlBody).toContain("Journal of Applied Research (JAR)");
    expect(email.body).not.toContain("JEA");
  });

  it("uses the workspace deadline instruction when no date is provided", () => {
    const email = buildReviewerInvitationEmail({
      ...input,
      responseDueDate: null,
    });
    expect(email.body).toContain(
      "the deadline shown in your reviewer workspace",
    );
    expect(email.body).not.toContain("undefined");
  });
});
