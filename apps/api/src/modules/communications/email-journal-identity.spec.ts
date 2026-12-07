import { renderJournalEmail } from "./email-template";

describe("Dynamic journal email identity", () => {
  it("uses platform identity when no journal is supplied", () => {
    const result = renderJournalEmail({
      category: "ACCOUNT",
      title: "Account verification",
      signOff: "SYSTEM",
    });
    expect(result.html).toContain("ILIRIAS Management System");
    expect(result.text).toContain("ILIRIAS Management System");
    expect(result.html).not.toContain(
      "Journal of Economy and its Applications",
    );
    expect(result.text).not.toContain("JEA");
  });

  it.each([
    { name: "Journal of Economy and its Applications", shortName: "JEA" },
    { name: "Journal of Applied Research", shortName: "JAR" },
  ])("uses the supplied identity for $shortName", (journal) => {
    const result = renderJournalEmail({
      category: "AUTHOR",
      title: "Editorial communication",
      journal,
      signOff: "EDITORIAL",
    });
    const label = `${journal.name} (${journal.shortName})`;
    expect(result.html).toContain(label);
    expect(result.text).toContain(label);
    expect(result.text).toContain("Editorial Office");
    if (journal.shortName !== "JEA") {
      expect(result.html).not.toContain("JEA");
      expect(result.text).not.toContain("JEA");
    }
  });

  it("escapes journal identity without altering paragraph content", () => {
    const result = renderJournalEmail({
      category: "PRODUCTION",
      title: "Proof",
      journal: { name: "<Research & Review>", shortName: "RR" },
      paragraphs: ["Existing editorial paragraph."],
      signOff: "PRODUCTION",
    });
    expect(result.html).toContain("&lt;Research &amp; Review&gt;");
    expect(result.html).not.toContain("<Research & Review>");
    expect(result.text).toContain("<Research & Review> (RR)");
    expect(result.text).toContain("Production Office");
    expect(result.text).toContain("Existing editorial paragraph.");
  });
});
