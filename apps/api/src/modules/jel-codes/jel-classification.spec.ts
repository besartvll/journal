import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  parseJelClassificationXml,
  seedJelCodes,
  type JelClassificationEntry,
} from "@jms/database";

const xml = readFileSync(
  resolve(
    __dirname,
    "../../../../../packages/database/data/jel-classification.xml",
  ),
  "utf8",
);

describe("official JEL classification import", () => {
  it("recursively extracts every classification with level and parent", () => {
    const entries = parseJelClassificationXml(xml);

    expect(entries).toHaveLength(1015);
    expect(entries.filter((entry) => entry.level === 1)).toHaveLength(20);
    expect(entries.filter((entry) => entry.level === 2)).toHaveLength(139);
    expect(entries.filter((entry) => entry.level === 3)).toHaveLength(856);
    expect(entries.find((entry) => entry.code === "A")).toEqual({
      code: "A",
      label: "General Economics and Teaching",
      level: 1,
      parentCode: null,
    });
    expect(entries.find((entry) => entry.code === "A10")).toEqual({
      code: "A10",
      label: "General",
      level: 3,
      parentCode: "A1",
    });
    expect(entries.find((entry) => entry.code === "C38")?.label).toContain(
      "Classification Methods",
    );
  });

  it("rejects malformed hierarchy instead of inventing a code", () => {
    expect(() =>
      parseJelClassificationXml(`
        <data>
          <classification level="1"><code>A</code><description>Root</description>
            <classification level="3"><code>A10</code><description>Leaf</description></classification>
          </classification>
        </data>`),
    ).toThrow("Invalid parent hierarchy for JEL code A10");
  });

  it("can be seeded repeatedly without creating duplicate records", async () => {
    const entries = parseJelClassificationXml(xml);
    const records = new Map<string, JelClassificationEntry>();
    const client = {
      jelCode: {
        upsert: jest.fn(
          async (input: {
            where: { code: string };
            update: Omit<JelClassificationEntry, "code">;
            create: JelClassificationEntry;
          }) => {
            records.set(input.where.code, {
              code: input.where.code,
              ...(records.has(input.where.code) ? input.update : input.create),
            });
          },
        ),
      },
    };

    await seedJelCodes(client, entries);
    await seedJelCodes(client, entries);

    expect(records.size).toBe(1015);
    expect(client.jelCode.upsert).toHaveBeenCalledTimes(2030);
    expect(records.get("B21")?.parentCode).toBe("B2");
  });
});
