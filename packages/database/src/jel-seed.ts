import type { JelClassificationEntry } from "./jel-classification";

type JelCodeSeedClient = {
  jelCode: {
    upsert(input: {
      where: { code: string };
      update: { label: string; level: number; parentCode: string | null };
      create: {
        code: string;
        label: string;
        level: number;
        parentCode: string | null;
      };
    }): Promise<unknown>;
  };
};

export async function seedJelCodes(
  client: JelCodeSeedClient,
  entries: JelClassificationEntry[],
) {
  for (const entry of entries) {
    await client.jelCode.upsert({
      where: { code: entry.code },
      update: {
        label: entry.label,
        level: entry.level,
        parentCode: entry.parentCode,
      },
      create: entry,
    });
  }
  return entries.length;
}
