import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import type { Prisma } from "@jms/database";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";

@ApiBearerAuth()
@ApiTags("reports")
@Controller("reports")
export class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("summary")
  @Permissions(PERMISSIONS.reportsRead)
  async summary(@CurrentUser() user: RequestUser) {
    const manuscriptWhere: Prisma.ManuscriptWhereInput = {
      deletedAt: null,
      journalId:
        user.roleKeys.includes(ROLE_KEYS.systemAdministrator) ||
        !user.journalIds.length
          ? undefined
          : { in: user.journalIds },
    };
    const [byStatus, byArticleType, reviewerWorkload, communicationFailures] =
      await Promise.all([
        this.prisma.manuscript.groupBy({
          by: ["status"],
          where: manuscriptWhere,
          _count: true,
        }),
        this.prisma.manuscript.groupBy({
          by: ["articleTypeId"],
          where: manuscriptWhere,
          _count: true,
        }),
        this.prisma.reviewer.findMany({
          where:
            manuscriptWhere.journalId === undefined
              ? undefined
              : {
                  assignments: {
                    some: { manuscript: manuscriptWhere },
                  },
                },
          select: {
            id: true,
            name: true,
            currentActiveReviews: true,
            totalReviewsCompleted: true,
            onTimeReviewRate: true,
          },
          orderBy: { currentActiveReviews: "desc" },
          take: 25,
        }),
        this.prisma.emailQueue.count({ where: { status: "FAILED" } }),
      ]);
    return {
      byStatus,
      byArticleType,
      reviewerWorkload,
      communicationFailures,
      exportFormats: ["xlsx", "csv", "pdf"],
    };
  }
}
