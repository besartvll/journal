import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";

@ApiBearerAuth()
@ApiTags("reports")
@Controller("reports")
export class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("summary")
  @Permissions(PERMISSIONS.reportsRead)
  async summary() {
    const [byStatus, byArticleType, reviewerWorkload, communicationFailures] =
      await Promise.all([
        this.prisma.manuscript.groupBy({ by: ["status"], _count: true }),
        this.prisma.manuscript.groupBy({ by: ["articleTypeId"], _count: true }),
        this.prisma.reviewer.findMany({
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
