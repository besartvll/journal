import { Body, Controller, Get, Param, Put } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsInt, IsObject, IsString, Max, Min } from "class-validator";
import { PERMISSIONS } from "@jms/shared";
import type { Prisma } from "@jms/database";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";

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

  @Get("system")
  @Permissions(PERMISSIONS.settingsManage)
  system() {
    return this.prisma.systemSetting.findMany({ orderBy: { key: "asc" } });
  }

  @Get("journal/:journalId/review-policy")
  @Permissions(PERMISSIONS.settingsView, PERMISSIONS.settingsManage)
  async reviewPolicy(@Param("journalId") journalId: string) {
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
  ) {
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
  ) {
    return this.prisma.journalSetting.upsert({
      where: { journalId_key: { journalId, key: dto.key } },
      update: { value: dto.value },
      create: { journalId, key: dto.key, value: dto.value },
    });
  }
}
