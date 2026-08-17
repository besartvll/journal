import { XMLParser } from "fast-xml-parser";

export type JelClassificationEntry = {
  code: string;
  label: string;
  level: number;
  parentCode: string | null;
};

type XmlClassification = {
  code?: unknown;
  description?: unknown;
  level?: unknown;
  classification?: XmlClassification | XmlClassification[];
};

type XmlDocument = {
  data?: { classification?: XmlClassification | XmlClassification[] };
};

const codePatterns: Record<number, RegExp> = {
  1: /^[A-Z]$/,
  2: /^[A-Z][0-9]$/,
  3: /^[A-Z][0-9]{2}$/,
};

export function parseJelClassificationXml(
  xml: string,
): JelClassificationEntry[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "",
    parseTagValue: false,
    trimValues: true,
  });
  const document = parser.parse(xml) as XmlDocument;
  const roots = asArray(document.data?.classification);
  if (!roots.length) {
    throw new Error("The JEL XML does not contain classification nodes.");
  }

  const entries: JelClassificationEntry[] = [];
  const seen = new Set<string>();

  const visit = (
    node: XmlClassification,
    parent: JelClassificationEntry | null,
  ) => {
    const code = readText(node.code).toUpperCase();
    const label = decodeDescription(readText(node.description));
    const level = Number(readText(node.level));
    if (!codePatterns[level]?.test(code)) {
      throw new Error(`Malformed level ${String(level)} JEL code: ${code}`);
    }
    if (!label) throw new Error(`JEL code ${code} has no description.`);
    if (seen.has(code)) throw new Error(`Duplicate JEL code in XML: ${code}`);
    if (level === 1 && parent) {
      throw new Error(`Level 1 JEL code ${code} cannot have a parent.`);
    }
    if (level > 1) {
      if (
        !parent ||
        parent.level !== level - 1 ||
        !code.startsWith(parent.code)
      ) {
        throw new Error(`Invalid parent hierarchy for JEL code ${code}.`);
      }
    }

    const entry: JelClassificationEntry = {
      code,
      label,
      level,
      parentCode: parent?.code ?? null,
    };
    entries.push(entry);
    seen.add(code);
    for (const child of asArray(node.classification)) visit(child, entry);
  };

  for (const root of roots) visit(root, null);
  return entries;
}

function asArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function readText(value: unknown) {
  return typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : "";
}

function decodeDescription(value: string) {
  return value
    .replaceAll("&bull;", "\u2022")
    .replaceAll("&ndash;", "\u2013")
    .replace(/\s+/g, " ")
    .trim();
}
