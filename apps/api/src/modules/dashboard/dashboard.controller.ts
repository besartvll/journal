import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";

@ApiBearerAuth()
@ApiTags("dashboard")
@Controller("dashboard")
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("editorial")
  @Permissions(
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.manuscriptsReadAssigned,
  )
  async editorial() {
    const now = new Date();
    const sevenDays = new Date(now.getTime() + 7 * 86_400_000);
    const [
      newSubmissions,
      awaitingEditor,
      underReview,
      awaitingDecision,
      overdueReviews,
      dueSoonReviews,
      acceptedAwaitingProduction,
      failedEmails,
      recentActivity,
    ] = await this.prisma.$transaction([
      this.prisma.manuscript.count({ where: { status: "SUBMITTED" } }),
      this.prisma.manuscript.count({
        where: { status: "AWAITING_EDITOR_ASSIGNMENT" },
      }),
      this.prisma.manuscript.count({
        where: {
          status: { in: ["UNDER_REVIEW", "REVIEWS_PARTIALLY_RECEIVED"] },
        },
      }),
      this.prisma.manuscript.count({
        where: { status: "AWAITING_EDITORIAL_DECISION" },
      }),
      this.prisma.reviewerAssignment.count({
        where: {
          reviewSubmittedAt: null,
          reviewDueAt: { lt: now },
          status: { notIn: ["DECLINED", "CANCELLED", "COMPLETED"] },
        },
      }),
      this.prisma.reviewerAssignment.count({
        where: {
          reviewSubmittedAt: null,
          reviewDueAt: { gte: now, lte: sevenDays },
        },
      }),
      this.prisma.manuscript.count({
        where: { status: "ACCEPTED", productionRecord: null },
      }),
      this.prisma.emailQueue.count({ where: { status: "FAILED" } }),
      this.prisma.auditLog.findMany({
        take: 10,
        orderBy: { createdAt: "desc" },
      }),
    ]);
    return {
      cards: {
        newSubmissions,
        awaitingEditor,
        underReview,
        awaitingDecision,
        overdueReviews,
        dueSoonReviews,
        acceptedAwaitingProduction,
        failedEmails,
      },
      recentActivity,
    };
  }
}
