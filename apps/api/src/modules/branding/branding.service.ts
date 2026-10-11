
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@jms/database";

import { PrismaService } from "../../prisma/prisma.service";
import type { RequestUser } from "../../common/current-user.decorator";
import type { BrandingConfigDto } from "./branding.dto";

import {
  assertJournalBrandingAccess,
  assertPlatformBrandingAccess,
} from "./branding-access";
import { validateStoredBrandingConfig } from "./branding-validation";

@Injectable()
export class BrandingService {
  constructor(private readonly prisma: PrismaService) {}

  async getPlatformBranding() {
    const setting = await this.prisma.systemSetting.findUnique({
      where: { key: "branding.published" },
    });

    return setting?.value ?? null;
  }

  async getJournalBranding(journalId: string) {
    const setting = await this.prisma.journalSetting.findUnique({
      where: {
        journalId_key: {
          journalId,
          key: "branding.published",
        },
      },
    });

    return setting?.value ?? null;
  }

  async getPlatformDraft(user: RequestUser) {
    assertPlatformBrandingAccess(user);

    const setting = await this.prisma.systemSetting.findUnique({
      where: { key: "branding.draft" },
    });

    return setting?.value ?? null;
  }

  async getJournalDraft(journalId: string, user: RequestUser) {
    assertJournalBrandingAccess(journalId, user);

    const setting = await this.prisma.journalSetting.findUnique({
      where: {
        journalId_key: {
          journalId,
          key: "branding.draft",
        },
      },
    });

    return setting?.value ?? null;
  }
  async savePlatformDraft(
    config: BrandingConfigDto,
    user: RequestUser,
  ) {
    assertPlatformBrandingAccess(user);

    await this.validateBrandingAssets(config.assets, null);

    const value = this.toJsonValue(config);

    return this.prisma.systemSetting.upsert({
      where: { key: "branding.draft" },
      update: { value },
      create: {
        key: "branding.draft",
        value,
        secret: false,
      },
    });
  }

  async saveJournalDraft(
    journalId: string,
    config: BrandingConfigDto,
    user: RequestUser,
  ) {
    assertJournalBrandingAccess(journalId, user);

    await this.validateBrandingAssets(config.assets, journalId);

    const value = this.toJsonValue(config);

    return this.prisma.journalSetting.upsert({
      where: {
        journalId_key: {
          journalId,
          key: "branding.draft",
        },
      },
      update: { value },
      create: {
        journalId,
        key: "branding.draft",
        value,
      },
    });
  }

  async publishPlatformBranding(user: RequestUser) {
    assertPlatformBrandingAccess(user);

    const draft = await this.prisma.systemSetting.findUnique({
      where: { key: "branding.draft" },
    });

    if (!draft) {
      throw new NotFoundException(
        "Platform branding draft not found",
      );
    }

    const config = await validateStoredBrandingConfig(draft.value);

    await this.validateBrandingAssets(config.assets, null);

    const value = this.toJsonValue(config);

    return this.prisma.systemSetting.upsert({
      where: { key: "branding.published" },
      update: { value },
      create: {
        key: "branding.published",
        value,
        secret: false,
      },
    });
  }

  private toJsonValue(
    config: BrandingConfigDto,
  ): Prisma.InputJsonValue {
    return {
      colors: {
        primary: config.colors.primary,
        secondary: config.colors.secondary,
        accent: config.colors.accent,
        surface: config.colors.surface,
        text: config.colors.text,
      },
      assets: {
        ...(config.assets?.logoFileId
          ? { logoFileId: config.assets.logoFileId }
          : {}),
        ...(config.assets?.darkLogoFileId
          ? { darkLogoFileId: config.assets.darkLogoFileId }
          : {}),
        ...(config.assets?.symbolFileId
          ? { symbolFileId: config.assets.symbolFileId }
          : {}),
        ...(config.assets?.faviconFileId
          ? { faviconFileId: config.assets.faviconFileId }
          : {}),
      },
    };
  }

  async publishJournalBranding(journalId: string, user: RequestUser) {
    assertJournalBrandingAccess(journalId, user);

    const draft = await this.prisma.journalSetting.findUnique({
      where: {
        journalId_key: {
          journalId,
          key: "branding.draft",
        },
      },
    });

    if (!draft) {
      throw new NotFoundException("Journal branding draft not found");
    }

    const config = await validateStoredBrandingConfig(draft.value);

    await this.validateBrandingAssets(config.assets, journalId);

    const value = this.toJsonValue(config);

    return this.prisma.journalSetting.upsert({
      where: {
        journalId_key: {
          journalId,
          key: "branding.published",
        },
      },
      update: { value },
      create: {
        journalId,
        key: "branding.published",
        value,
      },
    });
  }

  private async validateBrandingAssets(
    assets: BrandingConfigDto["assets"],
    journalId: string | null,
  ): Promise<void> {
    if (!assets) return;

    const fields = [
      ["logoFileId", "LOGO"],
      ["darkLogoFileId", "DARK_LOGO"],
      ["symbolFileId", "SYMBOL"],
      ["faviconFileId", "FAVICON"],
    ] as const;

    for (const [field, expectedKind] of fields) {
      const assetId = assets[field];

      if (!assetId) continue;

      const asset = await this.prisma.brandingAsset.findUnique({
        where: { id: assetId },
      });

      if (
        !asset ||
        asset.kind !== expectedKind ||
        asset.processingStatus !== "READY" ||
        asset.journalId !== journalId
      ) {
        throw new BadRequestException(
          `Invalid or unavailable branding asset: ${field}`,
        );
      }
    }
  }
}
