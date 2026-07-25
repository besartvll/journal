import { ForbiddenException, Injectable } from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import type { Prisma } from "@jms/database";
import { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";

type AssignmentForSchedule = {
  assignmentId: string;
  invitationResponse: string;
  invitationResponseDueAt: Date | null;
  invitationSentAt: Date | null;
  reviewDueAt: Date | null;
  reviewSubmittedAt: Date | null;
  status: string;
};

const DAY = 86_400_000;

export function calculateReviewScheduleStatus(
  assignment: AssignmentForSchedule,
  now = new Date(),
  dueSoonDays = 7,
) {
  if (["DECLINED", "CANCELLED"].includes(assignment.status)) {
    return {
      status: assignment.status === "DECLINED" ? "Declined" : "Cancelled",
      daysRemaining: null,
      daysOverdue: null,
    };
  }
  if (assignment.reviewSubmittedAt) {
    return { status: "Completed", daysRemaining: null, daysOverdue: null };
  }
  if (assignment.invitationResponse !== "ACCEPTED") {
    if (
      assignment.invitationResponseDueAt &&
      assignment.invitationResponseDueAt < now
    ) {
      return {
        status: "Invitation Overdue",
        daysRemaining: null,
        daysOverdue: Math.ceil(
          (now.getTime() - assignment.invitationResponseDueAt.getTime()) / DAY,
        ),
      };
    }
    return {
      status: "Awaiting Acceptance",
      daysRemaining: null,
      daysOverdue: null,
    };
  }
  if (!assignment.reviewDueAt)
    return { status: "On Track", daysRemaining: null, daysOverdue: null };
  const diffDays = Math.ceil(
    (assignment.reviewDueAt.getTime() - now.getTime()) / DAY,
  );
  if (diffDays < 0)
    return {
      status: "Overdue",
      daysRemaining: null,
      daysOverdue: Math.abs(diffDays),
    };
  if (diffDays === 0)
    return { status: "Due Today", daysRemaining: 0, daysOverdue: null };
  if (diffDays <= dueSoonDays)
    return { status: "Due Soon", daysRemaining: diffDays, daysOverdue: null };
  return { status: "On Track", daysRemaining: diffDays, daysOverdue: null };
}

@Injectable()
export class ReviewScheduleService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    filters: {
      status?: string;
      handlingEditorId?: string;
      journalId?: string;
    },
    user: RequestUser,
  ) {
    const canReadAll = user.permissions.includes(
      PERMISSIONS.manuscriptsReadAll,
    );
    const globalAdministrator = user.roleKeys.includes(
      ROLE_KEYS.systemAdministrator,
    );
    if (
      filters.journalId &&
      !globalAdministrator &&
      user.journalIds.length &&
      !user.journalIds.includes(filters.journalId)
    ) {
      throw new ForbiddenException("Journal is outside the assigned scope");
    }
    if (
      filters.handlingEditorId &&
      !canReadAll &&
      filters.handlingEditorId !== user.sub
    ) {
      throw new ForbiddenException(
        "Handling editors can only view their own schedule",
      );
    }

    const journalId = filters.journalId
      ? filters.journalId
      : !globalAdministrator && user.journalIds.length
        ? { in: user.journalIds }
        : undefined;
    const where: Prisma.ReviewerAssignmentWhereInput = {
      active: true,
      handlingEditorId: canReadAll ? filters.handlingEditorId : user.sub,
      manuscript: journalId ? { journalId } : undefined,
    };
    const assignments = await this.prisma.reviewerAssignment.findMany({
      where,
      include: { reviewer: true, manuscript: true, version: true },
      orderBy: [{ reviewDueAt: "asc" }, { invitationResponseDueAt: "asc" }],
    });
    const items = assignments.map((assignment) => {
      const derived = calculateReviewScheduleStatus(assignment);
      return {
        assignmentId: assignment.assignmentId,
        manuscriptId: assignment.manuscript.manuscriptId,
        versionId: assignment.version.versionId,
        reviewer: assignment.reviewerName,
        invitationDate: assignment.invitationSentAt,
        reviewDueDate: assignment.reviewDueAt,
        reviewSubmittedDate: assignment.reviewSubmittedAt,
        handlingEditorId: assignment.handlingEditorId,
        lastReminderDate: assignment.lastReminderAt,
        reminderCount: assignment.reminderCount,
        ...derived,
      };
    });
    return filters.status
      ? items.filter((item) => item.status === filters.status)
      : items;
  }
}
