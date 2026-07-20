import { Body, Controller, Get, Param, Put } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsObject, IsString } from "class-validator";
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
