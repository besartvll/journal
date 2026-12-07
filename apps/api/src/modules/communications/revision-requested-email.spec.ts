import { buildRevisionRequestedEmail } from "./revision-requested-email";

describe("Revision Requested email", () => {
  const input = {
    journal: { name: "Example Journal", shortName: "EJ" },
    recipientName: "Example Author",
    subject: "Final Decision - EJ-001",
    manuscriptReference: "EJ-001",
    manuscriptTitle: "Research <script>alert(1)</script>",
    revisionType: "Major revision" as const,
    dueDate: "2026-12-01",
    decisionLetter: "Please address <b>the methodology</b>.",
  };

  it("includes the actual revision decision, deadline and journal", () => {
    const email = buildRevisionRequestedEmail(input);
    expect(email.subject).toBe(input.subject);
    expect(email.text).toContain("Major revision");
    expect(email.text).toContain("Revision deadline: 2026-12-01");
    expect(email.text).toContain("Example Journal");
    expect(email.text).toContain(input.decisionLetter);
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<b>the methodology</b>");
    expect(email.html).toContain("&lt;script&gt;");
  });

  it("renders Minor Revision without inventing an absent deadline", () => {
    const email = buildRevisionRequestedEmail({
      ...input,
      revisionType: "Minor revision",
      dueDate: undefined,
    });
    expect(email.text).toContain("Minor revision");
    expect(email.text).not.toContain("Revision deadline:");
    expect(email.text).not.toContain("deadline indicated above");
  });
});
