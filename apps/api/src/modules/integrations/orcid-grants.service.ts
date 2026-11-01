import { Injectable } from "@nestjs/common";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { IntegrationSettingsService } from "./integration-settings.service";
@Injectable()
export class OrcidGrantsService {
  constructor(private readonly settings: IntegrationSettingsService) {}
  encrypt(token: string) {
    const key = Buffer.from(
      process.env.ORCID_TOKEN_ENCRYPTION_KEY ?? "",
      "hex",
    );
    if (key.length !== 32)
      throw new Error("ORCID encryption key is unavailable.");
    const iv = randomBytes(12),
      c = createCipheriv("aes-256-gcm", key, iv);
    const body = Buffer.concat([c.update(token, "utf8"), c.final()]);
    return [iv, c.getAuthTag(), body]
      .map((v) => v.toString("base64"))
      .join(".");
  }
  decrypt(value: string) {
    const [iv, tag, body] = value
      .split(".")
      .map((v) => Buffer.from(v, "base64"));
    const d = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(process.env.ORCID_TOKEN_ENCRYPTION_KEY ?? "", "hex"),
      iv,
    );
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString("utf8");
  }
  async save(
    tx: Prisma.TransactionClient,
    userId: string,
    orcid: string,
    token: { access_token?: string; scope?: string; expires_in?: number },
  ) {
    if (
      !this.settings.canWriteOrcid() ||
      !token.access_token ||
      !token.scope?.split(/\s+/).includes("/activities/update")
    ) {
      // A reconnect without write permission revokes any earlier local write grant.
      await tx.orcidGrant.updateMany({
        where: { userId },
        data: { revokedAt: new Date() },
      });
      return;
    }
    const data = {
      orcid,
      environment: this.settings.orcidEnvironment(),
      clientId: process.env.ORCID_CLIENT_ID ?? "",
      encryptedToken: this.encrypt(token.access_token),
      expiresAt: token.expires_in
        ? new Date(Date.now() + token.expires_in * 1000)
        : null,
      revokedAt: null,
    };
    await tx.orcidGrant.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  }
}
