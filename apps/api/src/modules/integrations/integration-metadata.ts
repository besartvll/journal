import { createHash } from "node:crypto";
import { XMLParser, XMLValidator } from "fast-xml-parser";

export type PublicationMetadata = {
  manuscriptId: string;
  journalId: string;
  title: string;
  abstract?: string;
  doi: string | null;
  url: string | null;
  date: string | null;
  pages: string | null;
  journal: string;
  issn: string | null;
  eIssn: string | null;
  publisher: string | null;
  prefix: string | null;
  volume: string | null;
  issue: string | null;
  authors: Array<{
    first: string;
    last: string;
    orcid: string | null;
    verified: boolean;
    userId: string | null;
  }>;
};
export function fingerprint(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export function xml(value: string) {
  return Array.from(value)
    .filter((character) => {
      const code = character.codePointAt(0)!;
      return code >= 32 || code === 9 || code === 10 || code === 13;
    })
    .join("")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
export function isPublicArticleUrl(value: string | null): boolean {
  try {
    const u = new URL(value ?? "");
    const h = u.hostname.toLowerCase();
    return (
      ["https:", "http:"].includes(u.protocol) &&
      !u.username &&
      !u.password &&
      h.includes(".") &&
      !h.endsWith(".local") &&
      !h.endsWith(".localhost") &&
      h !== "localhost" &&
      !/^[\d.]+$/.test(h) &&
      !h.includes(":") &&
      !["doi.org", "dx.doi.org"].includes(h)
    );
  } catch {
    return false;
  }
}
export function validIssn(s: string | null): boolean {
  if (!s || !/^\d{4}-\d{3}[\dX]$/i.test(s)) return false;
  const d = s.replace("-", "").toUpperCase();
  const sum = [...d.slice(0, 7)].reduce(
    (a, v, i) => a + Number(v) * (8 - i),
    0,
  );
  const check = (11 - (sum % 11)) % 11;
  return d[7] === (check === 10 ? "X" : String(check));
}
export function metadataErrors(m: PublicationMetadata): string[] {
  const errors: string[] = [];
  if (!m.title.trim()) errors.push("Article title is missing");
  if (!m.journal.trim()) errors.push("Journal title is missing");
  if (!m.doi || !/^10\.\d{4,9}\/\S+$/i.test(m.doi))
    errors.push("A valid allocated DOI is required");
  if (
    !m.prefix ||
    !/^10\.\d{4,9}$/.test(m.prefix) ||
    !m.doi?.toLowerCase().startsWith(m.prefix.toLowerCase() + "/")
  )
    errors.push("DOI must match the journal DOI prefix");
  if (!isPublicArticleUrl(m.url))
    errors.push(
      "A public article landing URL is required (not localhost or a DOI URL)",
    );
  if (!m.date || Number.isNaN(Date.parse(m.date)))
    errors.push("Publication date is missing");
  if (!validIssn(m.issn) && !validIssn(m.eIssn))
    errors.push("A valid journal ISSN or eISSN is required");
  if (!m.authors.length || m.authors.some((a) => !a.last.trim()))
    errors.push("Author names are required");
  return errors;
}
export function buildDeposit(
  m: PublicationMetadata,
  batchId: string,
  timestamp: Date,
  depositorName: string,
  email: string,
  registrant: string,
): string {
  const errors = metadataErrors(m);
  if (errors.length) throw new Error(errors.join("; "));
  const d = new Date(m.date!);
  const date = `<month>${d.getUTCMonth() + 1}</month><day>${d.getUTCDate()}</day><year>${d.getUTCFullYear()}</year>`;
  const authors = m.authors
    .map(
      (a, i) =>
        `<person_name sequence="${i === 0 ? "first" : "additional"}" contributor_role="author">` +
        (a.first ? `<given_name>${xml(a.first)}</given_name>` : "") +
        `<surname>${xml(a.last)}</surname>` +
        (a.orcid && /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i.test(a.orcid)
          ? `<ORCID authenticated="${a.verified}">https://orcid.org/${xml(a.orcid)}</ORCID>`
          : "") +
        `</person_name>`,
    )
    .join("");
  const issns =
    (validIssn(m.issn)
      ? `<issn media_type="print">${xml(m.issn!)}</issn>`
      : "") +
    (validIssn(m.eIssn)
      ? `<issn media_type="electronic">${xml(m.eIssn!)}</issn>`
      : "");
  const issue =
    m.volume && m.issue
      ? `<journal_issue><publication_date media_type="online">${date}</publication_date>` +
        `<journal_volume><volume>${xml(m.volume)}</volume></journal_volume><issue>${xml(m.issue)}</issue></journal_issue>`
      : "";
  const pageParts = m.pages?.match(
    /^\s*([\w]+)(?:\s*[-\u2013\u2014]\s*([\w]+))?\s*$/,
  );
  const pages = pageParts
    ? `<pages><first_page>${xml(pageParts[1])}</first_page>` +
      (pageParts[2] ? `<last_page>${xml(pageParts[2])}</last_page>` : "") +
      `</pages>`
    : "";
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<doi_batch version="5.3.1" xmlns="http://www.crossref.org/schema/5.3.1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:jats="http://www.ncbi.nlm.nih.gov/JATS1" xsi:schemaLocation="http://www.crossref.org/schema/5.3.1 https://data.crossref.org/schemas/crossref5.3.1.xsd">` +
    `<head><doi_batch_id>${xml(batchId)}</doi_batch_id><timestamp>${timestamp.toISOString().replace(/\D/g, "")}</timestamp>` +
    `<depositor><depositor_name>${xml(depositorName)}</depositor_name><email_address>${xml(email)}</email_address></depositor>` +
    `<registrant>${xml(registrant)}</registrant></head><body><journal>` +
    `<journal_metadata><full_title>${xml(m.journal)}</full_title>${issns}</journal_metadata>${issue}` +
    `<journal_article publication_type="full_text"><titles><title>${xml(m.title)}</title></titles>` +
    `<contributors>${authors}</contributors>` +
    (m.abstract?.trim()
      ? `<jats:abstract><jats:p>${xml(m.abstract.trim())}</jats:p></jats:abstract>`
      : "") +
    `<publication_date media_type="online">${date}</publication_date>${pages}` +
    `<doi_data><doi>${xml(m.doi!)}</doi><resource>${xml(m.url!)}</resource></doi_data>` +
    `</journal_article></journal></body></doi_batch>`
  );
}
export function parseDepositLog(text: string, doi: string, batchId: string) {
  if (
    text.length > 2_000_000 ||
    /<!DOCTYPE|<!ENTITY/i.test(text) ||
    XMLValidator.validate(text) !== true
  )
    return {
      status: "PENDING" as const,
      message: "No valid submission log is available yet.",
    };
  const parsed = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
    processEntities: false,
  }).parse(text);
  const root = parsed.doi_batch_diagnostic;
  if (!root || String(root["@_status"]).toLowerCase() !== "completed")
    return {
      status: "PENDING" as const,
      message: "Crossref is still processing this submission.",
    };
  const receivedBatch = String(root.batch_id ?? "").replace(/\.xml$/, "");
  if (receivedBatch !== batchId)
    return {
      status: "PENDING" as const,
      message: "Submission log identifier does not match.",
    };
  const records = Array.isArray(root.record_diagnostic)
    ? root.record_diagnostic
    : [root.record_diagnostic];
  const record = records.find(
    (v: Record<string, unknown> | undefined) =>
      v && String(v.doi).toLowerCase() === doi.toLowerCase(),
  );
  if (!record)
    return {
      status: "FAILED" as const,
      message: "Completed submission did not confirm the expected DOI.",
    };
  const status = String(record["@_status"]).toLowerCase();
  const message = String(record.msg ?? "Crossref returned a diagnostic.").slice(
    0,
    800,
  );
  if (status === "success") return { status: "SUCCEEDED" as const, message };
  if (status === "warning") return { status: "WARNING" as const, message };
  return { status: "FAILED" as const, message };
}
