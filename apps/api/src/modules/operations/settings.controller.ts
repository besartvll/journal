import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Put,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsInt, IsObject, IsString, Max, Min } from "class-validator";
import { PERMISSIONS } from "@jms/shared";
import type { Prisma } from "@jms/database";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { GeneralSettingsDto } from "./general-settings.dto";
import {
  NavigationLabelsDto,
  NAVIGATION_LABELS_KEY,
  readNavigationLabels,
} from "./navigation-labels.dto";
import {
  CurrentUser,
  type RequestUser,
} from "../../common/current-user.decorator";
import {
  assertSystemSettingsAccess,
  assertJournalSettingsAccess,
} from "./settings-access";

class SettingDto {
  @IsString()
  key!: string;

  @IsObject()
  value!: Prisma.InputJsonValue;
}

class ReviewPolicySettingsDto {
  @IsInt()
  @Min(1)
  @Max(90)
  defaultInvitationResponseDays!: number;

  @IsInt()
  @Min(1)
  @Max(180)
  defaultReviewDays!: number;

  @IsInt()
  @Min(1)
  @Max(180)
  defaultRevisionDays!: number;

  @IsInt()
  @Min(1)
  @Max(30)
  reviewReminderDaysBeforeDue!: number;
}

@ApiBearerAuth()
@ApiTags("settings")
@Controller("settings")
export class SettingsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("navigation-labels")
  async navigationLabels() {
    // Authenticated readers receive only this allowlisted, non-secret UI setting.
    const setting = await this.prisma.systemSetting.findFirst({
      where: { key: NAVIGATION_LABELS_KEY, secret: false },
      select: { value: true },
    });
    return { labels: readNavigationLabels(setting?.value) };
  }

  @Put("system/navigation-labels")
  @Permissions(PERMISSIONS.settingsManage)
  async updateNavigationLabels(
    @Body() dto: NavigationLabelsDto,
    @CurrentUser() user: RequestUser,
  ) {
    assertSystemSettingsAccess(user);
    const labels = readNavigationLabels(
      Object.fromEntries(dto.labels.map(({ id, label }) => [id, label])),
    );
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.systemSetting.findUnique({
        where: { key: NAVIGATION_LABELS_KEY },
        select: { secret: true },
      });
      if (existing?.secret) {
        throw new BadRequestException(
          "Navigation labels cannot overwrite a secret setting",
        );
      }
      await tx.systemSetting.upsert({
        where: { key: NAVIGATION_LABELS_KEY },
        update: { value: labels },
        create: { key: NAVIGATION_LABELS_KEY, value: labels, secret: false },
      });
      return { labels };
    });
  }

  @Get("system")
  @Permissions(PERMISSIONS.settingsManage)
  system(@CurrentUser() user: RequestUser) {
    assertSystemSettingsAccess(user);

    return this.prisma.systemSetting.findMany({
      where: {
        secret: false,
        NOT: {
          key: { startsWith: "branding." },
        },
      },
      select: {
        key: true,
        value: true,
        updatedAt: true,
      },
      orderBy: { key: "asc" },
    });
  }

  @Put("system/general")
  @Permissions(PERMISSIONS.settingsManage)
  async updateGeneralSettings(
    @Body() dto: GeneralSettingsDto,
    @CurrentUser() user: RequestUser,
  ) {
    assertSystemSettingsAccess(user);

    const settings = [
      ["general.platformName", dto.platformName.trim()],
      ["general.institutionName", dto.institutionName.trim()],
      ["general.contactEmail", dto.contactEmail.trim()],
      ["general.timezone", dto.timezone.trim()],
    ] as const;

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.systemSetting.findMany({
        where: {
          key: { in: settings.map(([key]) => key) },
        },
        select: { key: true, secret: true },
      });

      if (existing.some((setting) => setting.secret)) {
        throw new BadRequestException(
          "General settings cannot overwrite secret configurations",
        );
      }

      const updated = [];

      for (const [key, value] of settings) {
        const setting = await tx.systemSetting.upsert({
          where: { key },
          update: { value },
          create: {
            key,
            value,
            secret: false,
          },
          select: {
            key: true,
            value: true,
            updatedAt: true,
          },
        });

        updated.push(setting);
      }

      return updated;
    });
  }
  @Get("journal/:journalId/review-policy")
  @Permissions(PERMISSIONS.settingsView, PERMISSIONS.settingsManage)
  async reviewPolicy(
    @Param("journalId") journalId: string,
    @CurrentUser() user: RequestUser,
  ) {
    assertJournalSettingsAccess(journalId, user, "read");
    const journal = await this.prisma.journal.findUniqueOrThrow({
      where: { id: journalId },
      select: {
        id: true,
        name: true,
        shortName: true,
        reviewModel: true,
        defaultInvitationResponseDays: true,
        defaultReviewDays: true,
        defaultRevisionDays: true,
        updatedAt: true,
      },
    });

    const reminderRule = await this.prisma.reminderRule.findFirst({
      where: {
        journalId,
        category: "REVIEW_DEADLINE",
        relativeTo: "REVIEW_DUE_AT",
        active: true,
      },
      orderBy: { updatedAt: "desc" },
      select: { offsetDays: true },
    });

    return {
      ...journal,
      reviewReminderDaysBeforeDue: Math.abs(reminderRule?.offsetDays ?? -5),
    };
  }

  @Put("journal/:journalId/review-policy")
  @Permissions(PERMISSIONS.settingsManage)
  async updateReviewPolicy(
    @Param("journalId") journalId: string,
    @Body() dto: ReviewPolicySettingsDto,
    @CurrentUser() user: RequestUser,
  ) {
    assertJournalSettingsAccess(journalId, user, "manage");
    return this.prisma.$transaction(async (tx) => {
      const journal = await tx.journal.update({
        where: { id: journalId },
        data: {
          defaultInvitationResponseDays: dto.defaultInvitationResponseDays,
          defaultReviewDays: dto.defaultReviewDays,
          defaultRevisionDays: dto.defaultRevisionDays,
        },
        select: {
          id: true,
          name: true,
          shortName: true,
          reviewModel: true,
          defaultInvitationResponseDays: true,
          defaultReviewDays: true,
          defaultRevisionDays: true,
          updatedAt: true,
        },
      });

      await tx.reminderRule.updateMany({
        where: {
          journalId,
          category: "REVIEW_DEADLINE",
          relativeTo: "REVIEW_DUE_AT",
          active: true,
        },
        data: { active: false },
      });

      const offsetDays = -Math.abs(dto.reviewReminderDaysBeforeDue);

      await tx.reminderRule.upsert({
        where: {
          journalId_category_offsetDays_relativeTo: {
            journalId,
            category: "REVIEW_DEADLINE",
            offsetDays,
            relativeTo: "REVIEW_DUE_AT",
          },
        },
        update: {
          name: "Review deadline reminder",
          recipientTypes: ["REVIEWER"],
          active: true,
        },
        create: {
          journalId,
          name: "Review deadline reminder",
          category: "REVIEW_DEADLINE",
          offsetDays,
          relativeTo: "REVIEW_DUE_AT",
          recipientTypes: ["REVIEWER"],
          active: true,
        },
      });

      return {
        ...journal,
        reviewReminderDaysBeforeDue: dto.reviewReminderDaysBeforeDue,
      };
    });
  }

  @Put("journal/:journalId")
  @Permissions(PERMISSIONS.settingsManage)
  upsertJournalSetting(
    @Param("journalId") journalId: string,
    @Body() dto: SettingDto,
    @CurrentUser() user: RequestUser,
  ) {
    assertJournalSettingsAccess(journalId, user, "manage");
    if (dto.key === "branding" || dto.key.startsWith("branding.")) {
      throw new BadRequestException(
        "Branding settings must be managed through the Branding API",
      );
    }

    return this.prisma.journalSetting.upsert({
      where: { journalId_key: { journalId, key: dto.key } },
      update: { value: dto.value },
      create: { journalId, key: dto.key, value: dto.value },
    });
  }
}
