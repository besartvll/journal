// Fixed isolated services only. Never accepts a database URL from the caller.
import { spawn } from "node:child_process";
import { cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const env = {
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL:
    "postgresql://audit:audit-local-only@127.0.0.1:15433/ilirias_audit?schema=public",
  REDIS_URL: "redis://127.0.0.1:16379",
  JWT_ACCESS_SECRET: "audit-access-secret-for-isolated-tests-only",
  JWT_REFRESH_SECRET: "audit-refresh-secret-for-isolated-tests-only",
  PASSWORD_PEPPER: "audit-pepper-for-isolated-tests-only",
  SEED_USER_PASSWORD: "AuditOnly123!",
  E2E_PASSWORD: "AuditOnly123!",
  JWT_ACCESS_TTL: "15m",
  JWT_REFRESH_TTL: "7d",
  JWT_ACCESS_EXPIRES_IN: "15m",
  JWT_REFRESH_EXPIRES_IN: "7d",
  S3_ENDPOINT: "http://127.0.0.1:19000",
  S3_PUBLIC_ENDPOINT: "http://127.0.0.1:19000",
  S3_BUCKET: "jms-audit",
  S3_REGION: "us-east-1",
  S3_ACCESS_KEY: "audit-minio",
  S3_SECRET_KEY: "audit-local-only",
  S3_FORCE_PATH_STYLE: "true",
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "11025",
  SMTP_FROM: "audit@example.org",
  SMTP_USER: "",
  SMTP_PASS: "",
  PORT: "13001",
  API_PORT: "13001",
  WEB_APP_URL: "http://localhost:13000",
  FRONTEND_URL: "http://localhost:13000",
  CORS_ORIGINS: "http://localhost:13000",
  COOKIE_SECURE: "false",
  COOKIE_SAME_SITE: "lax",
  COOKIE_DOMAIN: "",
  NEXT_PUBLIC_API_URL: "http://localhost:13001",
  E2E_BASE_URL: "http://localhost:13000",
  ORCID_ENV: "test",
  ORCID_MEMBER_API: "false",
  ORCID_CLIENT_ID: "",
  ORCID_CLIENT_SECRET: "",
  ORCID_TOKEN_ENCRYPTION_KEY: "",
  ORCID_REDIRECT_URI: "",
  CROSSREF_LOGIN_ID: "",
  CROSSREF_LOGIN_PASSWORD: "",
  CROSSREF_TEST_LOGIN_ID: "",
  CROSSREF_TEST_LOGIN_PASSWORD: "",
};
const cli = (name) => resolve(root, "node_modules", ...name.split("/"));
function run(args, cwd = root) {
  return new Promise((ok, fail) => {
    const child = spawn(process.execPath, args, {
      cwd,
      env,
      stdio: "inherit",
      windowsHide: true,
    });
    child.on("error", fail);
    child.on("exit", (code) =>
      code === 0 ? ok() : fail(new Error(`Command failed (${code})`)),
    );
  });
}
const command = process.argv[2];
if (command === "prepare") {
  await run([
    cli("prisma/build/index.js"),
    "migrate",
    "deploy",
    "--config",
    "prisma.config.ts",
  ]);
  await run([cli("tsx/dist/cli.mjs"), "packages/database/prisma/seed.ts"]);
} else if (command === "api") {
  await run(["apps/api/dist/main.js"]);
} else if (command === "web") {
  env.NODE_ENV = "development";
  await run(
    [cli("next/dist/bin/next"), "dev", "-p", "13000"],
    resolve(root, "apps/web"),
  );
} else if (command === "web-production") {
  env.NODE_ENV = "production";
  env.PORT = "13000";
  env.HOSTNAME = "127.0.0.1";
  const standalone = resolve(root, "apps/web/.next/standalone/apps/web");
  cpSync(
    resolve(root, "apps/web/.next/static"),
    resolve(standalone, ".next/static"),
    { recursive: true },
  );
  cpSync(resolve(root, "apps/web/public"), resolve(standalone, "public"), {
    recursive: true,
  });
  await run([resolve(standalone, "server.js")]);
} else if (command === "e2e") {
  await run(
    [cli("@playwright/test/cli.js"), "test", ...process.argv.slice(3)],
    resolve(root, "apps/web"),
  );
} else if (command === "api-e2e") {
  await run(
    [
      cli("jest/bin/jest.js"),
      "--config",
      "test/jest-e2e.json",
      "--runInBand",
      ...process.argv.slice(3),
    ],
    resolve(root, "apps/api"),
  );
} else {
  throw new Error(
    "Usage: node scripts/audit-local.mjs prepare|api|web|web-production|e2e|api-e2e [test arguments]",
  );
}
