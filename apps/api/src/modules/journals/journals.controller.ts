import { Controller, Get, Param } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";

@ApiBearerAuth()
@ApiTags("journals")
@Controller("journals")
export class JournalsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Permissions(PERMISSIONS.journalsManage, PERMISSIONS.settingsManage)
  list() {
    return this.prisma.journal.findMany({
      where: { deletedAt: null },
      include: { articleTypes: true, reminderRules: true },
    });
  }

  @Get(":id/settings")
  @Permissions(PERMISSIONS.settingsManage)
  settings(@Param("id") id: string) {
    return this.prisma.journal.findUniqueOrThrow({
      where: { id },
      include: {
        settings: true,
        articleTypes: true,
        emailTemplates: true,
        reminderRules: true,
      },
    });
  }
}
