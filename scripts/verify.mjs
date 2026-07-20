import { spawnSync } from "node:child_process";

const env = {
  ...process.env,
  NODE_ENV: process.env.NODE_ENV ?? "test",
  DATABASE_URL:
    process.env.DATABASE_URL ??
    "postgresql://jms:jms@localhost:5432/jms?schema=public",
  REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
  JWT_ACCESS_SECRET:
    process.env.JWT_ACCESS_SECRET ??
    "local-access-secret-must-be-at-least-32-characters",
  JWT_REFRESH_SECRET:
    process.env.JWT_REFRESH_SECRET ??
    "local-refresh-secret-must-be-at-least-32-characters",
  WEB_APP_URL: process.env.WEB_APP_URL ?? "http://localhost:3000",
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

const npm = "npm";
const commands = [
  [npm, ["run", "db:generate"]],
  [npm, ["run", "db:validate"]],
  [npm, ["run", "format:check"]],
  [npm, ["run", "lint"]],
  [npm, ["run", "typecheck"]],
  [npm, ["test", "--workspaces", "--if-present"]],
  [npm, ["run", "build"]],
];

for (const [command, args] of commands) {
  console.log(`\n> ${command} ${args.join(" ")}`);
  const executable = process.platform === "win32" ? "cmd.exe" : command;
  const executableArgs =
    process.platform === "win32"
      ? ["/d", "/s", "/c", [command, ...args].join(" ")]
      : args;
  const result = spawnSync(executable, executableArgs, {
    stdio: "inherit",
    env,
    shell: false,
  });
  if (result.error) {
    console.error(result.error);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
