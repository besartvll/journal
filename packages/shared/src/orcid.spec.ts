import { formatOrcidInput, normalizeOrcid, validateOrcid } from "./orcid";

describe("ORCID utilities", () => {
  it.each([
    ["0000-0002-1825-0097", "0000-0002-1825-0097"],
    ["0000-0002-9079-593X", "0000-0002-9079-593X"],
    ["0000-0002-9079-593x", "0000-0002-9079-593X"],
    ["0000000218250097", "0000-0002-1825-0097"],
    ["https://orcid.org/0000-0002-1825-0097", "0000-0002-1825-0097"],
    ["https://orcid.org/0000-0002-1825-0097/", "0000-0002-1825-0097"],
  ])("normalizes %s", (input, expected) => {
    expect(normalizeOrcid(input)).toBe(expected);
  });

  it("inserts hyphens while typing", () => {
    expect(formatOrcidInput("0000000218250097")).toBe("0000-0002-1825-0097");
  });

  it.each([
    ["000A-0002-1825-0097", "FIRST_FIFTEEN"],
    ["000-00002-1825-0097", "FORMAT"],
    ["0000-0002-1825-0098", "CHECKSUM"],
    ["0000-0002-9079-593A", "FINAL_CHARACTER"],
  ])("rejects invalid ORCID %s", (input, code) => {
    expect(validateOrcid(input)).toEqual(
      expect.objectContaining({ valid: false, code }),
    );
  });

  it("keeps ORCID optional", () => {
    expect(normalizeOrcid(" ")).toBeUndefined();
  });
});
