import { Injectable, Logger } from "@nestjs/common";
import sharp from "sharp";
import { PrismaService } from "../../prisma/prisma.service";
import { StorageService } from "../../storage/storage.service";

const LOGO_CID = "ilirias-platform-logo";
const MARKER = 'data-ilirias-email-logo="true"';

export function insertEmailLogo(html: string, imageSource: string): string {
  if (html.includes(MARKER)) return html;

  const logo = `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ${MARKER}>
  <tr>
    <td align="center" style="padding:24px 16px;background:#ffffff;">
      <img src="${imageSource}" alt="ILIRIAS Research Institute" width="220"
        style="display:block;width:220px;max-width:100%;height:auto;border:0;" />
    </td>
  </tr>
</table>`;

  if (/<body\b[^>]*>/i.test(html)) {
    return html.replace(/<body\b[^>]*>/i, (opening) => opening + logo);
  }

  return logo + html;
}

@Injectable()
export class EmailBrandingService {
  private readonly logger = new Logger(EmailBrandingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  private async publishedLogo(): Promise<Buffer | null> {
    try {
      const setting = await this.prisma.systemSetting.findUnique({
        where: { key: "branding.published" },
        select: { value: true },
      });

      const value = setting?.value;
      if (!value || typeof value !== "object" || Array.isArray(value))
        return null;

      const config = value as { assets?: { logoFileId?: unknown } };
      const id = config.assets?.logoFileId;
      if (typeof id !== "string" || !id) return null;

      const asset = await this.prisma.brandingAsset.findFirst({
        where: {
          id,
          kind: "LOGO",
          journalId: null,
          processingStatus: "READY",
        },
        select: { storagePath: true, mimeType: true },
      });

      if (!asset) return null;
      if (!["image/png", "image/webp"].includes(asset.mimeType)) return null;

      const original = await this.storage.getObjectBuffer(asset.storagePath);
      return await sharp(original, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize({ width: 660, withoutEnlargement: true })
        .png()
        .toBuffer();
    } catch {
      this.logger.warn(
        "Published email logo unavailable; preserving the existing email body.",
      );
      return null;
    }
  }

  async forDelivery(html: string | null) {
    if (html === null) return { html, attachments: [] };

    const logo = await this.publishedLogo();
    if (!logo) return { html, attachments: [] };

    return {
      html: insertEmailLogo(html, `cid:${LOGO_CID}`),
      attachments: [
        {
          filename: "ilirias-logo.png",
          content: logo,
          contentType: "image/png",
          contentDisposition: "inline" as const,
          cid: LOGO_CID,
        },
      ],
    };
  }

  async forPreview(html: string): Promise<string> {
    const logo = await this.publishedLogo();
    return logo
      ? insertEmailLogo(
          html,
          `data:image/png;base64,${logo.toString("base64")}`,
        )
      : html;
  }
}
