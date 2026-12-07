import sharp from "sharp";
import {
  EmailBrandingService,
  insertEmailLogo,
} from "./email-branding.service";

describe("Email logo integration", () => {
  it("inserts the logo inside the body without changing existing content", () => {
    const original =
      "<html><body><p>Existing editorial text.</p></body></html>";
    const branded = insertEmailLogo(original, "cid:ilirias-platform-logo");
    expect(branded).toContain("<p>Existing editorial text.</p>");
    expect(branded.indexOf("<img")).toBeLessThan(branded.indexOf("<p>"));
    expect(branded).toContain('src="cid:ilirias-platform-logo"');
    expect(insertEmailLogo(branded, "cid:ilirias-platform-logo")).toBe(branded);
  });

  it("preserves the existing body when no published logo exists", async () => {
    const prisma = {
      systemSetting: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const storage = { getObjectBuffer: jest.fn() };
    const service = new EmailBrandingService(prisma as never, storage as never);
    await expect(service.forDelivery("<p>Existing text</p>")).resolves.toEqual({
      html: "<p>Existing text</p>",
      attachments: [],
    });
    expect(storage.getObjectBuffer).not.toHaveBeenCalled();
  });

  it("uses only a ready published platform logo and produces an inline PNG", async () => {
    const image = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 4,
        background: { r: 4, g: 43, b: 74, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const prisma = {
      systemSetting: {
        findUnique: jest.fn().mockResolvedValue({
          value: { assets: { logoFileId: "published-logo" } },
        }),
      },
      brandingAsset: {
        findFirst: jest.fn().mockResolvedValue({
          storagePath: "branding/platform/logo/test.png",
          mimeType: "image/png",
        }),
      },
    };
    const storage = { getObjectBuffer: jest.fn().mockResolvedValue(image) };
    const service = new EmailBrandingService(prisma as never, storage as never);

    const delivery = await service.forDelivery("<p>Existing text</p>");
    expect(prisma.brandingAsset.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "published-logo",
          kind: "LOGO",
          journalId: null,
          processingStatus: "READY",
        },
      }),
    );
    expect(delivery.html).toContain("cid:ilirias-platform-logo");
    expect(delivery.html).toContain("<p>Existing text</p>");
    expect(delivery.attachments).toHaveLength(1);
    expect(delivery.attachments[0].contentType).toBe("image/png");
    expect(delivery.attachments[0].cid).toBe("ilirias-platform-logo");

    const preview = await service.forPreview("<p>Existing text</p>");
    expect(preview).toContain("data:image/png;base64,");
    expect(preview).not.toContain("cid:");
    expect(preview).not.toMatch(/https?:\/\//);
  });

  it("preserves delivery content if storage is unavailable", async () => {
    const prisma = {
      systemSetting: {
        findUnique: jest.fn().mockResolvedValue({
          value: { assets: { logoFileId: "published-logo" } },
        }),
      },
      brandingAsset: {
        findFirst: jest.fn().mockResolvedValue({
          storagePath: "branding/platform/logo/test.png",
          mimeType: "image/png",
        }),
      },
    };
    const storage = {
      getObjectBuffer: jest.fn().mockRejectedValue(new Error("Unavailable")),
    };
    const service = new EmailBrandingService(prisma as never, storage as never);
    await expect(service.forDelivery("<p>Existing text</p>")).resolves.toEqual({
      html: "<p>Existing text</p>",
      attachments: [],
    });
  });
});
