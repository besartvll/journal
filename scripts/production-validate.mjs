const secrets = [
  ["POSTGRES_PASSWORD", new URL(process.env.DATABASE_URL).password],
  ["REDIS_PASSWORD", new URL(process.env.REDIS_URL).password],
  ["JWT_ACCESS_SECRET", process.env.JWT_ACCESS_SECRET],
  ["JWT_REFRESH_SECRET", process.env.JWT_REFRESH_SECRET],
  ["PASSWORD_PEPPER", process.env.PASSWORD_PEPPER],
  ["S3_SECRET_KEY", process.env.S3_SECRET_KEY],
];

for (const [name, value] of secrets) {
  if (!value || !/^[a-fA-F0-9]{64,}$/.test(value)) {
    throw new Error(name + " must be generated using openssl rand -hex 32");
  }
}

if (new Set(secrets.map(([, value]) => value)).size !== secrets.length) {
  throw new Error("Production secrets must be distinct.");
}

if (process.env.COOKIE_SECURE !== "true") {
  throw new Error("Production requires secure cookies.");
}
