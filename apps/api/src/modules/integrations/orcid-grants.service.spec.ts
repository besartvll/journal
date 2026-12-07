import { OrcidGrantsService } from "./orcid-grants.service";

describe("ORCID write grants", () => {
  const originalKey = process.env.ORCID_TOKEN_ENCRYPTION_KEY;
  beforeEach(() => {
    process.env.ORCID_TOKEN_ENCRYPTION_KEY = "01".repeat(32);
  });
  afterEach(() => {
    if (originalKey === undefined)
      delete process.env.ORCID_TOKEN_ENCRYPTION_KEY;
    else process.env.ORCID_TOKEN_ENCRYPTION_KEY = originalKey;
  });
  const settings = {
    canWriteOrcid: () => true,
    orcidEnvironment: () => "test",
  };
  it("encrypts tokens with authenticated encryption and rejects tampering", () => {
    const service = new OrcidGrantsService(settings as never);
    const encrypted = service.encrypt("isolated-test-token");
    expect(encrypted).not.toContain("isolated-test-token");
    expect(service.decrypt(encrypted)).toBe("isolated-test-token");
    const parts = encrypted.split(".");
    const bytes = Buffer.from(parts[2], "base64");
    bytes[0] ^= 1;
    parts[2] = bytes.toString("base64");
    expect(() => service.decrypt(parts.join("."))).toThrow();
  });
  it("revokes prior local permission when reconnection lacks activities/update", async () => {
    const tx = { orcidGrant: { updateMany: jest.fn(), upsert: jest.fn() } };
    const service = new OrcidGrantsService(settings as never);
    await service.save(tx as never, "user", "0000-0002-1825-0097", {
      access_token: "isolated-test-token",
      scope: "/authenticate",
    });
    expect(tx.orcidGrant.updateMany).toHaveBeenCalledWith({
      where: { userId: "user" },
      data: { revokedAt: expect.any(Date) },
    });
    expect(tx.orcidGrant.upsert).not.toHaveBeenCalled();
  });
  it("persists only ciphertext for a consenting sandbox grant", async () => {
    const tx = { orcidGrant: { updateMany: jest.fn(), upsert: jest.fn() } };
    const service = new OrcidGrantsService(settings as never);
    await service.save(tx as never, "user", "0000-0002-1825-0097", {
      access_token: "isolated-test-token",
      scope: "/authenticate /activities/update",
      expires_in: 3600,
    });
    const input = tx.orcidGrant.upsert.mock.calls[0][0];
    expect(JSON.stringify(input)).not.toContain("isolated-test-token");
    expect(input.create.environment).toBe("test");
    expect(service.decrypt(input.create.encryptedToken)).toBe(
      "isolated-test-token",
    );
  });
});
