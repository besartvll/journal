export const ORCID_PATTERN = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;

export type OrcidValidationResult =
  | { valid: true; value: string }
  | {
      valid: false;
      code: "FORMAT" | "FIRST_FIFTEEN" | "FINAL_CHARACTER" | "CHECKSUM";
      message: string;
    };

export function formatOrcidInput(value: string) {
  const compact = stripDecorations(value)
    .replace(/[\s-]/g, "")
    .toUpperCase()
    .slice(0, 16);
  return compact.match(/.{1,4}/g)?.join("-") ?? "";
}

export function validateOrcid(value: string): OrcidValidationResult {
  const stripped = stripDecorations(value);
  const compact = stripped.replace(/[\s-]/g, "").toUpperCase();
  if (/[^\d]/.test(compact.slice(0, 15))) {
    return {
      valid: false,
      code: "FIRST_FIFTEEN",
      message: "ORCID characters 1-15 must contain digits only.",
    };
  }
  if (compact.length >= 16 && !/[\dX]/.test(compact.charAt(15))) {
    return {
      valid: false,
      code: "FINAL_CHARACTER",
      message: "The final ORCID character must be a digit or uppercase X.",
    };
  }
  if (
    compact.length !== 16 ||
    (stripped.includes("-") && !ORCID_PATTERN.test(stripped.toUpperCase()))
  ) {
    return {
      valid: false,
      code: "FORMAT",
      message: "ORCID must contain four groups of four characters.",
    };
  }

  const canonical = formatOrcidInput(compact);
  if (!ORCID_PATTERN.test(canonical)) {
    return {
      valid: false,
      code: "FORMAT",
      message: "ORCID must match 0000-0000-0000-0000.",
    };
  }
  if (orcidCheckDigit(compact.slice(0, 15)) !== compact.charAt(15)) {
    return {
      valid: false,
      code: "CHECKSUM",
      message: "ORCID checksum is invalid.",
    };
  }
  return { valid: true, value: canonical };
}

export function normalizeOrcid(value?: string | null) {
  if (!value?.trim()) return undefined;
  const result = validateOrcid(value);
  if (!result.valid) throw new Error(result.message);
  return result.value;
}

function stripDecorations(value: string) {
  return value
    .trim()
    .replace(/\/+$/, "")
    .replace(/^https:\/\/orcid\.org\//i, "")
    .trim();
}

function orcidCheckDigit(firstFifteenDigits: string) {
  let total = 0;
  for (const digit of firstFifteenDigits) {
    total = (total + Number(digit)) * 2;
  }
  const result = (12 - (total % 11)) % 11;
  return result === 10 ? "X" : String(result);
}
