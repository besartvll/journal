import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Prisma } from "@jms/database";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";

const EMPTY_UUID = "00000000-0000-0000-0000-000000000000";

@ApiBearerAuth()
@ApiTags("dashboard")
@Controller("dashboard")
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("me")
  @Permissions(
    PERMISSIONS.manuscriptsReadOwn,
    PERMISSIONS.manuscriptsReadAssigned,
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.productionView,
    PERMISSIONS.auditRead,
  )
  async me(@CurrentUser() user: RequestUser) {
    const now = new Date();
    const sevenDays = new Date(now.getTime() + 7 * 86_400_000);
    const manuscriptScope = this.manuscriptScope(user);
    const [
      manuscriptTotal,
      newSubmissions,
      awaitingEditor,
      underReview,
      awaitingDecision,
      acceptedAwaitingProduction,
      overdueReviews,
      dueSoonReviews,
      failedEmails,
      unreadNotifications,
      manuscripts,
      recentActivity,
      activeUsers,
      deactivatedUsers,
    ] = await this.prisma.$transaction([
      this.prisma.manuscript.count({ where: manuscriptScope }),
      this.prisma.manuscript.count({
        where: { ...manuscriptScope, status: "SUBMITTED" },
      }),
      this.prisma.manuscript.count({
        where: { ...manuscriptScope, status: "AWAITING_EDITOR_ASSIGNMENT" },
      }),
      this.prisma.manuscript.count({
        where: {
          ...manuscriptScope,
          status: {
            in: ["UNDER_REVIEW", "REVIEWS_PARTIALLY_RECEIVED"] as never[],
          },
        },
      }),
      this.prisma.manuscript.count({
        where: { ...manuscriptScope, status: "AWAITING_EDITORIAL_DECISION" },
      }),
      this.prisma.manuscript.count({
        where: {
          ...manuscriptScope,
          status: {
            in: [
              "ACCEPTED",
              "IN_COPYEDITING",
              "PROOFS_SENT",
              "PROOF_CORRECTIONS_RECEIVED",
              "READY_FOR_PUBLICATION",
            ] as never[],
          },
        },
      }),
      this.prisma.reviewerAssignment.count({
        where: {
          ...this.assignmentScope(user),
          reviewSubmittedAt: null,
          reviewDueAt: { lt: now },
          status: { notIn: ["DECLINED", "CANCELLED", "COMPLETED"] },
        },
      }),
      this.prisma.reviewerAssignment.count({
        where: {
          ...this.assignmentScope(user),
          reviewSubmittedAt: null,
          reviewDueAt: { gte: now, lte: sevenDays },
        },
      }),
      this.can(user, PERMISSIONS.communicationsViewDeliveryStatus)
        ? this.prisma.emailQueue.count({ where: { status: "FAILED" } })
        : this.prisma.emailQueue.count({ where: { id: EMPTY_UUID } }),
      this.prisma.notification.count({
        where: {
          OR: [{ userId: user.sub }, { userId: null }],
          readAt: null,
        },
      }),
      this.prisma.manuscript.findMany({
        where: manuscriptScope,
        take: 8,
        orderBy: [{ submissionDate: "desc" }, { updatedAt: "desc" }],
        select: {
          id: true,
          manuscriptId: true,
          title: true,
          status: true,
          submissionDate: true,
          articleType: { select: { name: true } },
          editorAssignments: {
            where: { active: true },
            take: 1,
            select: { editor: { select: { fullName: true } } },
          },
        },
      }),
      this.can(user, PERMISSIONS.auditRead)
        ? this.prisma.auditLog.findMany({
            take: 8,
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              action: true,
              entityType: true,
              createdAt: true,
            },
          })
        : this.prisma.auditLog.findMany({
            where: { userId: user.sub },
            take: 8,
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              action: true,
              entityType: true,
              createdAt: true,
            },
          }),
      this.can(user, PERMISSIONS.usersView)
        ? this.prisma.user.count({ where: { active: true } })
        : this.prisma.user.count({ where: { id: EMPTY_UUID } }),
      this.can(user, PERMISSIONS.usersView)
        ? this.prisma.user.count({ where: { active: false } })
        : this.prisma.user.count({ where: { id: EMPTY_UUID } }),
    ]);

    return {
      cards: {
        manuscriptTotal,
        newSubmissions,
        awaitingEditor,
        underReview,
        awaitingDecision,
        acceptedAwaitingProduction,
        overdueReviews,
        dueSoonReviews,
        failedEmails,
        unreadNotifications,
        activeUsers,
        deactivatedUsers,
      },
      manuscripts: manuscripts.map((manuscript) => ({
        id: manuscript.id,
        manuscriptId: manuscript.manuscriptId ?? "Draft",
        title: manuscript.title,
        articleType: manuscript.articleType.name,
        status: manuscript.status,
        submittedAt: manuscript.submissionDate,
        editor:
          manuscript.editorAssignments[0]?.editor.fullName ?? "Unassigned",
      })),
      recentActivity,
    };
  }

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

  private can(user: RequestUser, permission: string) {
    return user.permissions.includes(permission);
  }

  private manuscriptScope(user: RequestUser): Prisma.ManuscriptWhereInput {
    if (this.can(user, PERMISSIONS.manuscriptsReadAll)) return {};
    if (this.can(user, PERMISSIONS.productionView)) {
      return {
        status: {
          in: [
            "ACCEPTED",
            "IN_COPYEDITING",
            "PROOFS_SENT",
            "PROOF_CORRECTIONS_RECEIVED",
            "READY_FOR_PUBLICATION",
            "PUBLISHED",
          ] as never[],
        },
      };
    }
    const ownershipFilters: Prisma.ManuscriptWhereInput[] = [];
    if (this.can(user, PERMISSIONS.manuscriptsReadOwn)) {
      ownershipFilters.push(
        { createdById: user.sub },
        { authors: { some: { author: { userId: user.sub } } } },
      );
    }
    if (this.can(user, PERMISSIONS.manuscriptsReadAssigned)) {
      ownershipFilters.push(
        {
          editorAssignments: {
            some: { editorId: user.sub, active: true },
          },
        },
        {
          reviewerAssignments: {
            some: { reviewer: { userId: user.sub }, active: true },
          },
        },
      );
    }
    return ownershipFilters.length
      ? { OR: ownershipFilters }
      : { id: EMPTY_UUID };
  }

  private assignmentScope(
    user: RequestUser,
  ): Prisma.ReviewerAssignmentWhereInput {
    if (this.can(user, PERMISSIONS.manuscriptsReadAll)) return {};
    if (this.can(user, PERMISSIONS.manuscriptsReadAssigned)) {
      return {
        OR: [
          { handlingEditorId: user.sub },
          { reviewer: { userId: user.sub } },
        ],
      };
    }
    return { id: EMPTY_UUID };
  }
}
