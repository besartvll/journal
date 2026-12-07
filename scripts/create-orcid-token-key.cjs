async function main() {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { randomBytes } = await import("node:crypto");
  const file = path.join(__dirname, "..", ".env");
  let content = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const matches = [...content.matchAll(/^ORCID_TOKEN_ENCRYPTION_KEY=(.*)$/gm)];
  if (matches.length > 1)
    throw Error(
      "Duplicate ORCID_TOKEN_ENCRYPTION_KEY entries. Keep one before proceeding.",
    );
  if (matches.length && matches[0][1].trim()) {
    const current = matches[0][1].trim().replace(/^(["'])(.*)\1$/, "$2");
    if (!/^[a-f\d]{64}$/i.test(current))
      throw Error(
        "The existing ORCID token encryption key is invalid; no changes made.",
      );
    console.log(
      "An encryption key already exists. It was preserved and was not displayed.",
    );
  } else {
    const key = randomBytes(32).toString("hex");
    if (fs.existsSync(file)) {
      const dir = path.join(
        __dirname,
        "..",
        "backups",
        "integration-environment-" + Date.now(),
      );
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(file, path.join(dir, ".env"));
    }
    content = matches.length
      ? content.replace(
          /^ORCID_TOKEN_ENCRYPTION_KEY=.*$/m,
          "ORCID_TOKEN_ENCRYPTION_KEY=" + key,
        )
      : content + "\nORCID_TOKEN_ENCRYPTION_KEY=" + key + "\n";
    fs.writeFileSync(file, content, { mode: 0o600 });
    console.log(
      "ORCID token encryption key configured in .env. Its value was not displayed.",
    );
  }
}
void main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
