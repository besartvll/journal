import Redis from "ioredis";
import { bounded } from "../platform-admin/platform-health.service";
import { ForbiddenException, Injectable } from "@nestjs/common";
import { ROLE_KEYS } from "@jms/shared";
import type { Prisma } from "@jms/database";
import { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";

type MetricTone = "neutral" | "green" | "yellow" | "red";

export type DashboardResponse = {
  workspace: string;
  metrics: Array<{
    key: string;
    label: string;
    value: number | string;
    detail: string;
    tone?: MetricTone;
  }>;
  records: Array<{
    id: string;
    reference: string;
    title: string;
    status: string;
    date: Date | null;
  }>;
  breakdown?: Array<{ label: string; value: number }>;
};

const PRODUCTION_STATUSES = [
  "ACCEPTED",
  "IN_COPYEDITING",
  "PROOFS_SENT",
  "PROOF_CORRECTIONS_RECEIVED",
  "READY_FOR_PUBLICATION",
  "PUBLISHED",
] as const;

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  forActiveWorkspace(user: RequestUser) {
    switch (user.activeRoleKey) {
      case ROLE_KEYS.systemAdministrator:
        return this.admin();
      case ROLE_KEYS.editorInChief:
      case ROLE_KEYS.managingEditor:
        return this.editorial(user);
      case ROLE_KEYS.handlingEditor:
        return this.handlingEditor(user);
      case ROLE_KEYS.reviewer:
        return this.reviewer(user);
      case ROLE_KEYS.author:
      case ROLE_KEYS.registeredUser:
        return this.author(user);
      case ROLE_KEYS.productionEditor:
        return this.production(user);
      case ROLE_KEYS.readOnlyAuditor:
        return this.audit(user);
      default:
        throw new ForbiddenException("No active workspace is assigned");
    }
  }

  async admin(): Promise<DashboardResponse> {
    const now = new Date();
    const [
      totalUsers,
      activeUsers,
      pendingVerification,
      suspendedUsers,
      deactivatedUsers,
      failedLogins,
      failedEmails,
      failedJobs,
      groupedRoles,
      recentUsers,
      database,
      redis,
    ] = await Promise.all([
      this.prisma.user.count({ where: { deletedAt: null } }),
      this.prisma.user.count({
        where: {
          active: true,
          deletedAt: null,
          emailVerifiedAt: { not: null },
        },
      }),
      this.prisma.user.count({
        where: { emailVerifiedAt: null, deletedAt: null },
      }),
      this.prisma.user.count({
        where: { lockedUntil: { gt: now }, deletedAt: null },
      }),
      this.prisma.user.count({
        where: { OR: [{ active: false }, { deletedAt: { not: null } }] },
      }),
      this.prisma.auditLog.count({ where: { action: "auth.failed_login" } }),
      this.prisma.emailQueue.count({ where: { status: "FAILED" } }),
      this.prisma.reminderExecution.count({
        where: { deliveryStatus: "FAILED" },
      }),
      this.prisma.userRole.groupBy({
        by: ["roleId"],
        where: { active: true, role: { active: true } },
        _count: { userId: true },
      }),
      this.prisma.user.findMany({
        take: 8,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          fullName: true,
          active: true,
          createdAt: true,
        },
      }),
      this.checkDatabase(),
      this.checkRedis(),
    ]);
    const roleNames = await this.prisma.role.findMany({
      where: { id: { in: groupedRoles.map((entry) => entry.roleId) } },
      select: { id: true, name: true },
    });
    const roleNameById = new Map(roleNames.map((role) => [role.id, role.name]));
    return {
      workspace: ROLE_KEYS.systemAdministrator,
      metrics: [
        metric("totalUsers", "Total users", totalUsers, "All user accounts"),
        metric(
          "activeUsers",
          "Active users",
          activeUsers,
          "Verified and active",
          "green",
        ),
        metric(
          "pendingVerification",
          "Pending verification",
          pendingVerification,
          "Email confirmation required",
          "yellow",
        ),
        metric(
          "suspendedUsers",
          "Suspended users",
          suspendedUsers,
          "Currently locked",
          "red",
        ),
        metric(
          "deactivatedUsers",
          "Deactivated users",
          deactivatedUsers,
          "Inactive or deleted",
          "red",
        ),
        metric(
          "failedLogins",
          "Failed login attempts",
          failedLogins,
          "Recorded security events",
          "yellow",
        ),
        metric(
          "failedEmails",
          "Failed email jobs",
          failedEmails,
          "Delivery failures",
          "red",
        ),
        metric(
          "failedJobs",
          "Background-job failures",
          failedJobs,
          "Reminder execution failures",
          "red",
        ),
        metric(
          "systemHealth",
          "System health",
          database === "ok" && redis === "ok" ? "Operational" : "Degraded",
          "PostgreSQL and Redis checks; see Maintenance for storage and workers",
          database === "ok" && redis === "ok" ? "green" : "red",
        ),
        metric(
          "postgresql",
          "PostgreSQL",
          database,
          "Live query check",
          database === "ok" ? "green" : "red",
        ),
        metric(
          "redis",
          "Redis",
          redis,
          "Redis PING command check",
          redis === "ok" ? "green" : "red",
        ),
      ],
      records: recentUsers.map((user) => ({
        id: user.id,
        reference: user.email,
        title: user.fullName,
        status: user.active ? "ACTIVE" : "INACTIVE",
        date: user.createdAt,
      })),
      breakdown: groupedRoles.map((entry) => ({
        label: roleNameById.get(entry.roleId) ?? "Unknown role",
        value: entry._count.userId,
      })),
    };
  }

  async editorial(user: RequestUser): Promise<DashboardResponse> {
    const journalId = this.journalFilter(user);
    const now = new Date();
    const sevenDays = new Date(now.getTime() + 7 * 86_400_000);
    const manuscriptWhere: Prisma.ManuscriptWhereInput = {
      deletedAt: null,
      journalId,
    };
    const assignmentWhere: Prisma.ReviewerAssignmentWhereInput = {
      manuscript: { journalId },
      active: true,
    };
    const [
      newSubmissions,
      awaitingEditor,
      underReview,
      awaitingDecision,
      overdueReviews,
      dueSoonReviews,
      accepted,
      recent,
    ] = await Promise.all([
      this.prisma.manuscript.count({
        where: { ...manuscriptWhere, status: "SUBMITTED" },
      }),
      this.prisma.manuscript.count({
        where: { ...manuscriptWhere, status: "AWAITING_EDITOR_ASSIGNMENT" },
      }),
      this.prisma.manuscript.count({
        where: {
          ...manuscriptWhere,
          status: { in: ["UNDER_REVIEW", "REVIEWS_PARTIALLY_RECEIVED"] },
        },
      }),
      this.prisma.manuscript.count({
        where: { ...manuscriptWhere, status: "AWAITING_EDITORIAL_DECISION" },
      }),
      this.prisma.reviewerAssignment.count({
        where: {
          ...assignmentWhere,
          reviewSubmittedAt: null,
          reviewDueAt: { lt: now },
          status: { notIn: ["DECLINED", "CANCELLED", "COMPLETED"] },
        },
      }),
      this.prisma.reviewerAssignment.count({
        where: {
          ...assignmentWhere,
          reviewSubmittedAt: null,
          reviewDueAt: { gte: now, lte: sevenDays },
        },
      }),
      this.prisma.manuscript.count({
        where: { ...manuscriptWhere, status: "ACCEPTED" },
      }),
      this.recentManuscripts(manuscriptWhere),
    ]);
    return {
      workspace: user.activeRoleKey ?? ROLE_KEYS.managingEditor,
      metrics: [
        metric(
          "newSubmissions",
          "New submissions",
          newSubmissions,
          "Awaiting technical checks",
        ),
        metric(
          "awaitingEditor",
          "Awaiting editor",
          awaitingEditor,
          "Unassigned manuscripts",
          "yellow",
        ),
        metric(
          "underReview",
          "Under review",
          underReview,
          "Active peer review",
        ),
        metric(
          "awaitingDecision",
          "Awaiting decision",
          awaitingDecision,
          "Editorial action required",
          "yellow",
        ),
        metric(
          "overdueReviews",
          "Overdue reviews",
          overdueReviews,
          "Past review deadline",
          "red",
        ),
        metric(
          "dueSoonReviews",
          "Reviews due soon",
          dueSoonReviews,
          "Next seven days",
          "yellow",
        ),
        metric(
          "accepted",
          "Accepted",
          accepted,
          "Awaiting production",
          "green",
        ),
      ],
      records: recent,
    };
  }

  async handlingEditor(user: RequestUser): Promise<DashboardResponse> {
    const now = new Date();
    const sevenDays = new Date(now.getTime() + 7 * 86_400_000);
    const assigned: Prisma.ManuscriptWhereInput = {
      deletedAt: null,
      editorAssignments: {
        some: { editorId: user.sub, active: true },
      },
    };
    const reviewScope: Prisma.ReviewerAssignmentWhereInput = {
      handlingEditorId: user.sub,
      active: true,
    };
    const [
      assignedCount,
      awaitingResponse,
      activeReviews,
      dueSoon,
      overdue,
      received,
      readyForRecommendation,
      pendingRevisions,
      recent,
    ] = await Promise.all([
      this.prisma.manuscript.count({ where: assigned }),
      this.prisma.reviewerAssignment.count({
        where: {
          ...reviewScope,
          status: { in: ["INVITATION_PENDING", "INVITATION_SENT"] },
        },
      }),
      this.prisma.reviewerAssignment.count({
        where: {
          ...reviewScope,
          status: {
            in: ["ACCEPTED", "REVIEW_IN_PROGRESS", "DUE_SOON", "OVERDUE"],
          },
        },
      }),
      this.prisma.reviewerAssignment.count({
        where: {
          ...reviewScope,
          reviewSubmittedAt: null,
          reviewDueAt: { gte: now, lte: sevenDays },
        },
      }),
      this.prisma.reviewerAssignment.count({
        where: {
          ...reviewScope,
          reviewSubmittedAt: null,
          reviewDueAt: { lt: now },
        },
      }),
      this.prisma.reviewerAssignment.count({
        where: { ...reviewScope, reviewSubmittedAt: { not: null } },
      }),
      this.prisma.manuscript.count({
        where: {
          ...assigned,
          status: { in: ["REVIEWS_COMPLETED", "AWAITING_EDITORIAL_DECISION"] },
        },
      }),
      this.prisma.manuscript.count({
        where: {
          ...assigned,
          status: {
            in: [
              "MAJOR_REVISION_REQUESTED",
              "MINOR_REVISION_REQUESTED",
              "REVISION_SUBMITTED",
            ],
          },
        },
      }),
      this.recentManuscripts(assigned),
    ]);
    return {
      workspace: ROLE_KEYS.handlingEditor,
      metrics: [
        metric(
          "assigned",
          "Assigned manuscripts",
          assignedCount,
          "Active editor assignments",
        ),
        metric(
          "awaitingResponse",
          "Invitations awaiting response",
          awaitingResponse,
          "Reviewer responses pending",
          "yellow",
        ),
        metric(
          "activeReviews",
          "Active reviews",
          activeReviews,
          "Reviews in progress",
        ),
        metric(
          "dueSoon",
          "Reviews due soon",
          dueSoon,
          "Next seven days",
          "yellow",
        ),
        metric(
          "overdue",
          "Overdue reviews",
          overdue,
          "Past review deadline",
          "red",
        ),
        metric(
          "received",
          "Received reviews",
          received,
          "Submitted reports",
          "green",
        ),
        metric(
          "ready",
          "Ready for recommendation",
          readyForRecommendation,
          "Editorial recommendation required",
          "yellow",
        ),
        metric(
          "revisions",
          "Pending revisions",
          pendingRevisions,
          "Author revision workflow",
        ),
      ],
      records: recent,
    };
  }

  async reviewer(user: RequestUser): Promise<DashboardResponse> {
    const now = new Date();
    const sevenDays = new Date(now.getTime() + 7 * 86_400_000);
    const scope: Prisma.ReviewerAssignmentWhereInput = {
      active: true,
      reviewer: { userId: user.sub, active: true },
    };
    const [
      newInvitations,
      activeReviews,
      draftReviews,
      dueSoon,
      overdue,
      completed,
      certificates,
      assignments,
    ] = await Promise.all([
      this.prisma.reviewerAssignment.count({
        where: {
          ...scope,
          status: { in: ["INVITATION_PENDING", "INVITATION_SENT"] },
        },
      }),
      this.prisma.reviewerAssignment.count({
        where: {
          ...scope,
          status: {
            in: ["ACCEPTED", "REVIEW_IN_PROGRESS", "DUE_SOON", "OVERDUE"],
          },
        },
      }),
      this.prisma.reviewReport.count({
        where: { draft: true, assignment: scope },
      }),
      this.prisma.reviewerAssignment.count({
        where: {
          ...scope,
          reviewSubmittedAt: null,
          reviewDueAt: { gte: now, lte: sevenDays },
        },
      }),
      this.prisma.reviewerAssignment.count({
        where: { ...scope, reviewSubmittedAt: null, reviewDueAt: { lt: now } },
      }),
      this.prisma.reviewerAssignment.count({
        where: { ...scope, reviewSubmittedAt: { not: null } },
      }),
      this.prisma.reviewerAssignment.count({
        where: { ...scope, certificateId: { not: null } },
      }),
      this.prisma.reviewerAssignment.findMany({
        where: scope,
        take: 8,
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          assignmentId: true,
          status: true,
          reviewDueAt: true,
          manuscript: { select: { title: true } },
        },
      }),
    ]);
    return {
      workspace: ROLE_KEYS.reviewer,
      metrics: [
        metric(
          "newInvitations",
          "New invitations",
          newInvitations,
          "Awaiting your response",
          "yellow",
        ),
        metric(
          "activeReviews",
          "Active reviews",
          activeReviews,
          "Accepted assignments",
        ),
        metric(
          "draftReviews",
          "Draft reviews",
          draftReviews,
          "Saved but not submitted",
        ),
        metric(
          "dueSoon",
          "Reviews due soon",
          dueSoon,
          "Next seven days",
          "yellow",
        ),
        metric(
          "overdue",
          "Overdue reviews",
          overdue,
          "Past review deadline",
          "red",
        ),
        metric(
          "completed",
          "Completed reviews",
          completed,
          "Submitted reports",
          "green",
        ),
        metric(
          "certificates",
          "Certificates",
          certificates,
          "Available certificates",
        ),
      ],
      records: assignments.map((assignment) => ({
        id: assignment.id,
        reference: assignment.assignmentId,
        title: assignment.manuscript.title,
        status: assignment.status,
        date: assignment.reviewDueAt,
      })),
    };
  }

  async author(user: RequestUser): Promise<DashboardResponse> {
    const ownership: Prisma.ManuscriptWhereInput = {
      deletedAt: null,
      OR: [
        { createdById: user.sub },
        { authors: { some: { author: { userId: user.sub } } } },
      ],
    };
    const [
      drafts,
      submitted,
      underCheck,
      underReview,
      revisions,
      decisions,
      accepted,
      published,
      communications,
      recent,
    ] = await Promise.all([
      this.prisma.manuscript.count({
        where: { ...ownership, status: "DRAFT" },
      }),
      this.prisma.manuscript.count({
        where: { ...ownership, status: "SUBMITTED" },
      }),
      this.prisma.manuscript.count({
        where: {
          ...ownership,
          status: {
            in: ["ADMINISTRATIVE_CHECK", "RETURNED_FOR_TECHNICAL_CORRECTIONS"],
          },
        },
      }),
      this.prisma.manuscript.count({
        where: {
          ...ownership,
          status: { in: ["UNDER_REVIEW", "REVISION_UNDER_REVIEW"] },
        },
      }),
      this.prisma.manuscript.count({
        where: {
          ...ownership,
          status: {
            in: ["MAJOR_REVISION_REQUESTED", "MINOR_REVISION_REQUESTED"],
          },
        },
      }),
      this.prisma.manuscript.count({
        where: { ...ownership, latestDecisionId: { not: null } },
      }),
      this.prisma.manuscript.count({
        where: { ...ownership, status: "ACCEPTED" },
      }),
      this.prisma.manuscript.count({
        where: { ...ownership, status: "PUBLISHED" },
      }),
      this.prisma.communicationLog.count({
        where: { recipientType: "Authors", manuscript: ownership },
      }),
      this.recentManuscripts(ownership),
    ]);
    return {
      workspace: ROLE_KEYS.author,
      metrics: [
        metric("drafts", "Draft submissions", drafts, "Ready to resume"),
        metric(
          "submitted",
          "Submitted manuscripts",
          submitted,
          "Submission received",
        ),
        metric(
          "underCheck",
          "Under check",
          underCheck,
          "Administrative review",
        ),
        metric(
          "underReview",
          "Under review",
          underReview,
          "Peer-review workflow",
        ),
        metric(
          "revisions",
          "Revision requests",
          revisions,
          "Author action required",
          revisions ? "yellow" : "neutral",
        ),
        metric("decisions", "Decisions", decisions, "Permitted decisions"),
        metric(
          "accepted",
          "Accepted manuscripts",
          accepted,
          "Accepted for publication",
          "green",
        ),
        metric(
          "published",
          "Published manuscripts",
          published,
          "Published articles",
          "green",
        ),
        metric(
          "communications",
          "Recent communications",
          communications,
          "Author-visible messages",
        ),
      ],
      records: recent,
    };
  }

  async production(user: RequestUser): Promise<DashboardResponse> {
    const scope: Prisma.ManuscriptWhereInput = {
      deletedAt: null,
      journalId: this.journalFilter(user),
      status: { in: [...PRODUCTION_STATUSES] },
    };
    const [
      accepted,
      copyediting,
      proofs,
      corrections,
      ready,
      delayed,
      published,
      recent,
    ] = await Promise.all([
      this.prisma.manuscript.count({ where: { ...scope, status: "ACCEPTED" } }),
      this.prisma.manuscript.count({
        where: { ...scope, status: "IN_COPYEDITING" },
      }),
      this.prisma.manuscript.count({
        where: { ...scope, status: "PROOFS_SENT" },
      }),
      this.prisma.manuscript.count({
        where: { ...scope, status: "PROOF_CORRECTIONS_RECEIVED" },
      }),
      this.prisma.manuscript.count({
        where: { ...scope, status: "READY_FOR_PUBLICATION" },
      }),
      this.prisma.productionRecord.count({
        where: {
          manuscript: scope,
          updatedAt: { lt: new Date(Date.now() - 14 * 86_400_000) },
        },
      }),
      this.prisma.manuscript.count({
        where: { ...scope, status: "PUBLISHED" },
      }),
      this.recentManuscripts(scope),
    ]);
    return {
      workspace: ROLE_KEYS.productionEditor,
      metrics: [
        metric(
          "accepted",
          "Accepted manuscripts",
          accepted,
          "Awaiting copyediting",
        ),
        metric(
          "copyediting",
          "Awaiting copyediting",
          copyediting,
          "Copyediting in progress",
        ),
        metric("proofs", "Proofs awaiting delivery", proofs, "Proof workflow"),
        metric(
          "corrections",
          "Proof corrections pending",
          corrections,
          "Corrections received",
          "yellow",
        ),
        metric(
          "ready",
          "Ready for publication",
          ready,
          "Publication action available",
          "green",
        ),
        metric(
          "delayed",
          "Delayed production records",
          delayed,
          "No update in fourteen days",
          "red",
        ),
        metric(
          "published",
          "Recently published",
          published,
          "Published records",
          "green",
        ),
      ],
      records: recent,
    };
  }

  async audit(user: RequestUser): Promise<DashboardResponse> {
    const journalId = this.journalFilter(user);
    const manuscriptScope: Prisma.ManuscriptWhereInput = {
      deletedAt: null,
      journalId,
    };
    const [
      manuscripts,
      reviewHistory,
      communications,
      overdueReviews,
      auditLogs,
      recent,
    ] = await Promise.all([
      this.prisma.manuscript.count({ where: manuscriptScope }),
      this.prisma.reviewReport.count({
        where: { assignment: { manuscript: manuscriptScope } },
      }),
      this.prisma.communicationLog.count({
        where: { manuscript: manuscriptScope },
      }),
      this.prisma.reviewerAssignment.count({
        where: {
          manuscript: manuscriptScope,
          reviewSubmittedAt: null,
          reviewDueAt: { lt: new Date() },
        },
      }),
      this.prisma.auditLog.count(),
      this.recentManuscripts(manuscriptScope),
    ]);
    return {
      workspace: ROLE_KEYS.readOnlyAuditor,
      metrics: [
        metric(
          "manuscripts",
          "Manuscript history",
          manuscripts,
          "Permitted journal records",
        ),
        metric(
          "reviews",
          "Review history",
          reviewHistory,
          "Review reports recorded",
        ),
        metric(
          "communications",
          "Communication history",
          communications,
          "Logged communications",
        ),
        metric(
          "deadlineCompliance",
          "Overdue reviews",
          overdueReviews,
          "Deadline exceptions",
          overdueReviews ? "red" : "green",
        ),
        metric("auditLogs", "Audit logs", auditLogs, "Immutable audit events"),
      ],
      records: recent,
    };
  }

  private journalFilter(user: RequestUser) {
    return user.roleKeys.includes(ROLE_KEYS.systemAdministrator) ||
      !user.journalIds.length
      ? undefined
      : { in: user.journalIds };
  }

  private async recentManuscripts(where: Prisma.ManuscriptWhereInput) {
    const manuscripts = await this.prisma.manuscript.findMany({
      where,
      take: 8,
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        manuscriptId: true,
        title: true,
        status: true,
        updatedAt: true,
      },
    });
    return manuscripts.map((manuscript) => ({
      id: manuscript.id,
      reference: manuscript.manuscriptId ?? "Draft",
      title: manuscript.title,
      status: manuscript.status,
      date: manuscript.updatedAt,
    }));
  }

  private async checkDatabase() {
    try {
      await bounded(this.prisma.$queryRaw`SELECT 1`);
      return "ok";
    } catch {
      return "unavailable";
    }
  }

  private async checkRedis() {
    if (!process.env.REDIS_URL) return "not configured";
    const client = new Redis(process.env.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 1000,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
      enableOfflineQueue: false,
    });
    client.on("error", () => undefined);
    try {
      await bounded(client.connect());
      if ((await bounded(client.ping())) !== "PONG") return "unavailable";
      return "ok";
    } catch {
      return "unavailable";
    } finally {
      client.disconnect();
    }
  }
}

function metric(
  key: string,
  label: string,
  value: number | string,
  detail: string,
  tone: MetricTone = "neutral",
) {
  return { key, label, value, detail, tone };
}
