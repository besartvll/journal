import { Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { PrismaService } from "../../prisma/prisma.service";
import { Permissions } from "../../common/permissions.decorator";
import { PaginationDto } from "../../common/pagination.dto";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";

@ApiBearerAuth()
@ApiTags("audit")
@Controller("audit-logs")
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Permissions(PERMISSIONS.auditRead)
  async list(@Query() query: PaginationDto, @CurrentUser() user: RequestUser) {
    const skip = (query.page - 1) * query.pageSize;
    const where = user.journalIds.length
      ? { journalId: { in: user.journalIds } }
      : {};
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: query.pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }
}
