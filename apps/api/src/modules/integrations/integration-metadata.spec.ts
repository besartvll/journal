import {
  buildDeposit,
  fingerprint,
  isPublicArticleUrl,
  metadataErrors,
  parseDepositLog,
  PublicationMetadata,
  validIssn,
} from "./integration-metadata";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { metadata } from "./integration-test-fixtures";

describe("Crossref metadata and final diagnostics", () => {
  it("builds escaped XML with publication and issue metadata", () => {
    const body = buildDeposit(
      metadata,
      "batch-1",
      new Date(metadata.date!),
      "ILIRIAS",
      "office@ilirias.com",
      "ILIRIAS",
    );
    expect(XMLValidator.validate(body)).toBe(true);
    expect(body).toContain("<timestamp>20261015120000000</timestamp>");
    expect(body).toContain("<jats:abstract>");
    expect(body).toContain("Research &amp; &lt;evidence&gt;");
    expect(body).toContain('<ORCID authenticated="true">');
    const p = new XMLParser().parse(body);
    expect(p.doi_batch.body.journal.journal_article.doi_data.doi).toBe(
      metadata.doi,
    );
  });
  it.each([
    "http://localhost:3000/article/1",
    "https://127.0.0.1/x",
    "https://doi.org/10.1234/x",
    "javascript:alert(1)",
    "https://u:password@example.org/a",
  ])("blocks invalid landing page %s", (url) =>
    expect(isPublicArticleUrl(url)).toBe(false),
  );
  it("requires a journal-owned prefix and valid ISSN", () => {
    expect(validIssn(metadata.issn)).toBe(true);
    expect(validIssn("2217-7974")).toBe(false);
    expect(
      metadataErrors({ ...metadata, prefix: "10.9876", issn: "1234-0000" }),
    ).toHaveLength(2);
  });
  it("does not register an article on HTTP transport text alone", () =>
    expect(parseDepositLog("SUCCESS", metadata.doi!, "batch").status).toBe(
      "PENDING",
    ));
  const log = (status: string, doi = metadata.doi!, batch = "batch") =>
    `<doi_batch_diagnostic status="completed"><batch_id>${batch}</batch_id><record_diagnostic status="${status}"><doi>${doi}</doi><msg>Result</msg></record_diagnostic></doi_batch_diagnostic>`;
  it.each([
    ["Success", "SUCCEEDED"],
    ["Warning", "WARNING"],
    ["Failure", "FAILED"],
  ])("interprets final %s diagnostics", (a, b) =>
    expect(parseDepositLog(log(a), metadata.doi!, "batch").status).toBe(b),
  );
  it("rejects a mismatched batch", () =>
    expect(
      parseDepositLog(
        log("Success", metadata.doi!, "other"),
        metadata.doi!,
        "batch",
      ).status,
    ).toBe("PENDING"));
  it("rejects success for a different DOI", () =>
    expect(
      parseDepositLog(log("Success", "10.1234/other"), metadata.doi!, "batch")
        .status,
    ).toBe("FAILED"));
  it("rejects external entity payloads", () =>
    expect(
      parseDepositLog(
        '<!DOCTYPE x [<!ENTITY x SYSTEM "file:///etc/passwd">]><x>&x;</x>',
        metadata.doi!,
        "batch",
      ).status,
    ).toBe("PENDING"));
  it("detects metadata revisions for idempotence", () => {
    expect(fingerprint(metadata)).toBe(fingerprint({ ...metadata }));
    expect(fingerprint(metadata)).not.toBe(
      fingerprint({ ...metadata, title: "Updated" }),
    );
  });
});
