import { spawn } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const baseEnv = {
  ...process.env,
  DATABASE_URL:
    process.env.DATABASE_URL ??
    "postgresql://postgres:postgres@localhost:5432/journal_management?schema=public",
  REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
  JWT_ACCESS_SECRET:
    process.env.JWT_ACCESS_SECRET ??
    "local-access-secret-must-be-at-least-32-characters",
  JWT_REFRESH_SECRET:
    process.env.JWT_REFRESH_SECRET ??
    "local-refresh-secret-must-be-at-least-32-characters",
  JWT_ACCESS_TTL: process.env.JWT_ACCESS_TTL ?? "15m",
  JWT_REFRESH_TTL: process.env.JWT_REFRESH_TTL ?? "7d",
  JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN ?? "15m",
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN ?? "7d",
  JWT_REFRESH_COOKIE_MAX_AGE_DAYS:
    process.env.JWT_REFRESH_COOKIE_MAX_AGE_DAYS ?? "7",
  PORT: process.env.PORT ?? "3001",
  API_PORT: process.env.API_PORT ?? "3001",
  WEB_APP_URL: process.env.WEB_APP_URL ?? "http://localhost:3000",
  FRONTEND_URL: process.env.FRONTEND_URL ?? "http://localhost:3000",
  CORS_ORIGINS: process.env.CORS_ORIGINS ?? "http://localhost:3000",
  NEXT_PUBLIC_API_URL:
    process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001",
  COOKIE_SECURE: process.env.COOKIE_SECURE ?? "false",
  COOKIE_SAME_SITE: process.env.COOKIE_SAME_SITE ?? "lax",
  COOKIE_PATH: process.env.COOKIE_PATH ?? "/",
  REFRESH_COOKIE_NAME: process.env.REFRESH_COOKIE_NAME ?? "jms_refresh",
  SMTP_HOST: process.env.SMTP_HOST ?? "localhost",
  SMTP_PORT: process.env.SMTP_PORT ?? "1025",
  SMTP_FROM: process.env.SMTP_FROM ?? "editorial-office@example.org",
  S3_ENDPOINT: process.env.S3_ENDPOINT ?? "http://localhost:9000",
  S3_REGION: process.env.S3_REGION ?? "us-east-1",
  S3_BUCKET: process.env.S3_BUCKET ?? "jms-files",
  S3_ACCESS_KEY: process.env.S3_ACCESS_KEY ?? "minio",
  S3_SECRET_KEY: process.env.S3_SECRET_KEY ?? "minio-password",
  S3_FORCE_PATH_STYLE: process.env.S3_FORCE_PATH_STYLE ?? "true",
  PASSWORD_PEPPER:
    process.env.PASSWORD_PEPPER ?? "local-password-pepper-at-least-16-chars",
};

const children = [
  ["api", ["run", "dev:api"]],
  ["web", ["run", "dev:web"]],
].map(([name, args]) => {
  const child = spawn(npm, args, {
    env: baseEnv,
    shell: false,
    stdio: ["ignore", "pipe", "pipe"],
  });

  child.stdout.on("data", (chunk) => {
    process.stdout.write(`[${name}] ${chunk}`);
  });
  child.stderr.on("data", (chunk) => {
    process.stderr.write(`[${name}] ${chunk}`);
  });
  child.on("exit", (code) => {
    if (code) process.exitCode = code;
  });
  return child;
});

function stop() {
  for (const child of children) child.kill();
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
