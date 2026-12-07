import { SENDER_IDENTITIES, senderFor } from "./email-classification";

describe("system email sender", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.SYSTEM_FROM_EMAIL;
    delete process.env.SMTP_FROM;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("uses the configured SMTP address for account messages by default", () => {
    process.env.SMTP_FROM = " verification@example.org ";
    expect(senderFor(SENDER_IDENTITIES.system).email).toBe(
      "verification@example.org",
    );
  });

  it("ignores a blank override", () => {
    process.env.SYSTEM_FROM_EMAIL = " ";
    process.env.SMTP_FROM = "verification@example.org";
    expect(senderFor(SENDER_IDENTITIES.system).email).toBe(
      "verification@example.org",
    );
  });

  it("honors an explicit system sender override", () => {
    process.env.SYSTEM_FROM_EMAIL = " accounts@example.org ";
    process.env.SMTP_FROM = "verification@example.org";
    expect(senderFor(SENDER_IDENTITIES.system).email).toBe(
      "accounts@example.org",
    );
  });

  it("retains the default for local development without sender settings", () => {
    expect(senderFor(SENDER_IDENTITIES.system).email).toBe(
      "no-reply@ilirias.com",
    );
  });
});
