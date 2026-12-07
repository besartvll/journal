export function assertAuditDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
  if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "15433" ||
    url.pathname !== "/ilirias_audit" ||
    process.env.SMTP_HOST !== "127.0.0.1" ||
    process.env.SMTP_PORT !== "11025"
  ) {
    throw new Error(
      "Integration tests require isolated audit services. Run node scripts/audit-local.mjs api-e2e.",
    );
  }
}
