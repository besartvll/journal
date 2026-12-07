import { buildFinalDecisionEmail } from "./final-decision-email";

describe("Final decision email", () => {
  it("preserves the original plain text and escapes editorial content in HTML", () => {
    const body =
      "Final Editorial Decision: Reject\n\nDecision Letter\nPreserve <editor text> & reasoning.";
    const result = buildFinalDecisionEmail({
      journal: { name: "Journal of Applied Research", shortName: "JAR" },
      recipientName: "Test Author",
      subject: "Final Decision - TEST-001",
      body,
    });
    expect(result.text).toBe(body);
    expect(result.html).toContain("Journal of Applied Research (JAR)");
    expect(result.html).toContain("Dear Test Author,");
    expect(result.html).toContain(
      "Preserve &lt;editor text&gt; &amp; reasoning.",
    );
    expect(result.html).not.toContain("JEA");
  });

  it("retains revision due date and instructions supplied by the existing process", () => {
    const body = [
      "Final Editorial Decision: Major Revision",
      "",
      "Decision Letter",
      "Existing decision letter.",
      "",
      "Revision Due Date",
      "2027-01-15",
      "",
      "Revision Instructions",
      "Existing revision instructions.",
    ].join("\n");
    const result = buildFinalDecisionEmail({
      journal: { name: "Test Journal", shortName: "TJ" },
      subject: "Final Decision - TEST-002",
      body,
    });
    expect(result.text).toBe(body);
    expect(result.html).toContain("2027-01-15");
    expect(result.html).toContain("Existing revision instructions.");
  });
});
