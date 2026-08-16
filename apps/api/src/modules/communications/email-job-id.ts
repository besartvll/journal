import { createHash } from "node:crypto";

export function emailJobId(idempotencyKey: string) {
  return `email-${createHash("sha256").update(idempotencyKey).digest("hex")}`;
}
