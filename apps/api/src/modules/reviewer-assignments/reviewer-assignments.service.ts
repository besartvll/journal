import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@jms/database";
import { ROLE_KEYS, formatReviewerAssignmentId } from "@jms/shared";
import { createHash, randomBytes } from "node:crypto";
import type { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { ManuscriptTransitionService } from "../workflow/manuscript-transition.service";
import {
  type RecordedEmail,
  WorkflowEventsService,
} from "../workflow/workflow-events.service";
import type {
  InviteReviewerDto,
  InviteReviewersDto,
  ReplaceReviewerDto,
  ReviewerResponseDto,
} from "./dto";

type InvitationInput = Omit<InviteReviewersDto, "reviewerIds"> & {
  reviewerIds: string[];
};

@Injectable()
export class ReviewerAssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: ManuscriptTransitionService,
    private readonly events: WorkflowEventsService,
  ) {}

  invite(dto: InviteReviewerDto, user: RequestUser) {
    return this.inviteMany(
      {
        manuscriptId: dto.manuscriptId,
        versionId: dto.versionId,
        reviewRoundId: dto.reviewRoundId,
        reviewerIds: [dto.reviewerId],
        invitationResponseDueAt: dto.invitationResponseDueAt,
        reviewDueAt: dto.reviewDueAt,
        notes: dto.notes,
      },
      user,
    ).then((assignments) => assignments[0]);
  }

  async inviteMany(dto: InvitationInput, user: RequestUser) {
    this.assertHandlingEditor(user);
    const result = await this.prisma.$transaction(async (tx) => {
      const context = await this.loadRound(tx, dto, user);
      const reviewers = await tx.reviewer.findMany({
        where: {
          id: { in: [...new Set(dto.reviewerIds)] },
          active: true,
          blacklisted: false,
          deletedAt: null,
        },
      });
      if (reviewers.length !== new Set(dto.reviewerIds).size) {
        throw new BadRequestException(
          "One or more selected Reviewers are unavailable",
        );
      }
      this.assertNoAuthorConflicts(context.manuscript, reviewers);
      const duplicates = await tx.reviewerAssignment.findMany({
        where: {
          reviewRoundId: context.id,
          reviewerId: { in: reviewers.map((reviewer) => reviewer.id) },
          active: true,
          status: { notIn: ["DECLINED", "CANCELLED", "COMPLETED"] },
        },
        select: { reviewerId: true },
      });
      if (duplicates.length) {
        throw new BadRequestException(
          "A selected Reviewer already has an active assignment in this round",
        );
      }

      const assignments = [];
      const recordedEmails: RecordedEmail[] = [];
      for (const reviewer of reviewers) {
        const assignment = await this.createAssignment(
          tx,
          context,
          reviewer,
          dto,
          user,
        );
        assignments.push(assignment);
        recordedEmails.push(
          ...(await this.events.record(tx, {
            actor: user,
            action: "workflow.reviewer_invited",
            entityType: "ReviewerAssignment",
            entityId: assignment.id,
            manuscriptId: context.manuscript.id,
            versionId: context.versionId,
            reviewRoundId: context.id,
            newValues: {
              assignmentId: assignment.assignmentId,
              responseDueAt: assignment.invitationResponseDueAt,
              reviewDueAt: assignment.reviewDueAt,
            },
            title: `Reviewer invitation - ${context.manuscript.manuscriptId}`,
            body: `Please respond by ${assignment.invitationResponseDueAt?.toISOString().slice(0, 10)}.`,
            recipients: [
              {
                userId: reviewer.userId ?? undefined,
                email: reviewer.email,
                recipientType: "Reviewer",
              },
            ],
          })),
        );
      }

      const invitationCount = await tx.reviewerAssignment.count({
        where: {
          reviewRoundId: context.id,
          active: true,
          status: { notIn: ["DECLINED", "CANCELLED"] },
        },
      });
      if (
        context.manuscript.status === "REVIEWER_SELECTION" &&
        invitationCount >= context.requiredReviewCount
      ) {
        const transitioned = await this.transitions.apply(tx, {
          manuscriptId: context.manuscript.id,
          action: "SEND_REVIEWER_INVITATIONS",
          actor: user,
          reason: `${invitationCount} Reviewer invitations sent for round ${context.roundNumber}.`,
          metadata: { reviewRoundId: context.id },
        });
        recordedEmails.push(...transitioned.recordedEmails);
      }
      return { assignments, recordedEmails };
    });
    await this.events.dispatch(result.recordedEmails);
    return result.assignments;
  }

  async replace(id: string, dto: ReplaceReviewerDto, user: RequestUser) {
    this.assertHandlingEditor(user);
    const result = await this.prisma.$transaction(async (tx) => {
      const previous = await tx.reviewerAssignment.findFirst({
        where: {
          id,
          OR: [{ active: true }, { status: "DECLINED" }],
          handlingEditorId: user.sub,
          manuscript: {
            journalId: user.journalIds.length
              ? { in: user.journalIds }
              : undefined,
          },
        },
        include: {
          reviewRound: {
            include: {
              version: true,
              manuscript: {
                include: {
                  journal: true,
                  authors: { include: { author: true } },
                },
              },
            },
          },
        },
      });
      if (!previous?.reviewRound) {
        throw new NotFoundException("Reviewer assignment not found");
      }
      if (["COMPLETED", "CANCELLED"].includes(previous.status)) {
        throw new ConflictException(
          "This Reviewer assignment cannot be replaced",
        );
      }
      const reason = dto.reason.trim();
      if (!reason)
        throw new BadRequestException("A replacement reason is required");
      const reviewer = await tx.reviewer.findFirst({
        where: {
          id: dto.reviewerId,
          active: true,
          blacklisted: false,
          deletedAt: null,
        },
      });
      if (!reviewer) throw new BadRequestException("Reviewer is unavailable");
      this.assertNoAuthorConflicts(previous.reviewRound.manuscript, [reviewer]);
      const duplicate = await tx.reviewerAssignment.findFirst({
        where: {
          reviewRoundId: previous.reviewRound.id,
          reviewerId: reviewer.id,
          active: true,
        },
      });
      if (duplicate) {
        throw new BadRequestException(
          "The replacement Reviewer already has an active round assignment",
        );
      }
      await tx.reviewerAssignment.update({
        where: { id: previous.id },
        data: {
          active: false,
          status: "CANCELLED",
          cancelledAt: new Date(),
          declineReason: reason,
        },
      });
      if (previous.invitationResponse === "ACCEPTED") {
        await tx.reviewer.update({
          where: { id: previous.reviewerId },
          data: { currentActiveReviews: { decrement: 1 } },
        });
      }
      const replacement = await this.createAssignment(
        tx,
        previous.reviewRound,
        reviewer,
        {
          invitationResponseDueAt: dto.invitationResponseDueAt,
          reviewDueAt: dto.reviewDueAt,
          notes: reason,
        },
        user,
        previous.id,
      );
      const recordedEmails = await this.events.record(tx, {
        actor: user,
        action: "workflow.reviewer_replaced",
        entityType: "ReviewerAssignment",
        entityId: replacement.id,
        manuscriptId: previous.manuscriptId,
        versionId: previous.versionId,
        reviewRoundId: previous.reviewRound.id,
        previousValues: { assignmentId: previous.assignmentId },
        newValues: { assignmentId: replacement.assignmentId },
        title: `Reviewer invitation - ${previous.reviewRound.manuscript.manuscriptId}`,
        body: "You have been invited as a replacement Reviewer.",
        recipients: [
          {
            userId: reviewer.userId ?? undefined,
            email: reviewer.email,
            recipientType: "Reviewer",
          },
        ],
      });
      return { replacement, recordedEmails };
    });
    await this.events.dispatch(result.recordedEmails);
    return result.replacement;
  }

  async expire(id: string, user: RequestUser) {
    this.assertHandlingEditor(user);
    const result = await this.prisma.$transaction(async (tx) => {
      const assignment = await tx.reviewerAssignment.findFirst({
        where: {
          id,
          active: true,
          handlingEditorId: user.sub,
          status: { in: ["INVITATION_PENDING", "INVITATION_SENT"] },
          invitationResponse: "NO_RESPONSE",
          invitationResponseDueAt: { lte: new Date() },
          manuscript: {
            journalId: user.journalIds.length
              ? { in: user.journalIds }
              : undefined,
          },
        },
        include: { manuscript: { select: { manuscriptId: true } } },
      });
      if (!assignment) {
        throw new NotFoundException("Expired invitation not found");
      }
      const expired = await tx.reviewerAssignment.update({
        where: { id },
        data: {
          status: "NO_RESPONSE",
          declineReason: "Invitation expired without a response.",
        },
      });
      const recordedEmails = await this.events.record(tx, {
        actor: user,
        action: "workflow.reviewer_invitation_expired",
        entityType: "ReviewerAssignment",
        entityId: assignment.id,
        manuscriptId: assignment.manuscriptId,
        versionId: assignment.versionId,
        reviewRoundId: assignment.reviewRoundId,
        newValues: { status: "NO_RESPONSE" },
        title: `Reviewer invitation expired - ${assignment.manuscript.manuscriptId}`,
        body: "The invitation deadline passed without a Reviewer response.",
        recipients: [],
      });
      return { expired, recordedEmails };
    });
    await this.events.dispatch(result.recordedEmails);
    return result.expired;
  }

  async respond(id: string, dto: ReviewerResponseDto, user: RequestUser) {
    if (user.activeRoleKey !== ROLE_KEYS.reviewer) {
      throw new ForbiddenException("The active Reviewer workspace is required");
    }
    const result = await this.prisma.$transaction(async (tx) => {
      let existing = await tx.reviewerAssignment.findFirst({
        where: {
          id,
          active: true,
          reviewer: { userId: user.sub, active: true },
        },
        include: {
          reviewer: true,
          reviewRound: true,
          manuscript: {
            select: {
              id: true,
              manuscriptId: true,
              status: true,
              handlingEditorId: true,
            },
          },
        },
      });
      if (!existing?.reviewRound)
        throw new NotFoundException("Assignment not found");
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`review-round:${existing.reviewRound.id}`}))`;
      existing = await tx.reviewerAssignment.findFirst({
        where: {
          id,
          active: true,
          reviewer: { userId: user.sub, active: true },
        },
        include: {
          reviewer: true,
          reviewRound: true,
          manuscript: {
            select: {
              id: true,
              manuscriptId: true,
              status: true,
              handlingEditorId: true,
            },
          },
        },
      });
      if (!existing?.reviewRound)
        throw new NotFoundException("Assignment not found");
      if (
        !["INVITATION_PENDING", "INVITATION_SENT"].includes(existing.status)
      ) {
        throw new ConflictException("Invitation has already been answered");
      }
      if (
        existing.invitationResponseDueAt &&
        existing.invitationResponseDueAt < new Date()
      ) {
        throw new ConflictException("Invitation response deadline has passed");
      }
      if (!dto.conflictOfInterestDeclaration.trim()) {
        throw new BadRequestException(
          "A conflict-of-interest declaration is required",
        );
      }
      if (
        dto.response === "ACCEPTED" &&
        !dto.confidentialityAgreementAccepted
      ) {
        throw new BadRequestException("Confidentiality terms must be accepted");
      }
      if (dto.response === "DECLINED" && !dto.declineReason?.trim()) {
        throw new BadRequestException("A decline reason is required");
      }
      const responseUpdate = await tx.reviewerAssignment.updateMany({
        where: {
          id,
          active: true,
          status: { in: ["INVITATION_PENDING", "INVITATION_SENT"] },
          invitationResponse: "NO_RESPONSE",
        },
        data: {
          invitationResponse: dto.response,
          invitationResponseAt: new Date(),
          conflictOfInterestDeclaration:
            dto.conflictOfInterestDeclaration.trim(),
          confidentialityAgreementAccepted:
            dto.response === "ACCEPTED" && dto.confidentialityAgreementAccepted,
          declineReason:
            dto.response === "DECLINED" ? dto.declineReason?.trim() : null,
          status: dto.response === "ACCEPTED" ? "ACCEPTED" : "DECLINED",
          active: dto.response === "ACCEPTED",
        },
      });
      if (responseUpdate.count !== 1) {
        throw new ConflictException("Invitation has already been answered");
      }
      const assignment = {
        ...existing,
        invitationResponse: dto.response,
        status: dto.response === "ACCEPTED" ? "ACCEPTED" : "DECLINED",
        active: dto.response === "ACCEPTED",
      };
      if (dto.response === "ACCEPTED") {
        const workload = await tx.reviewer.updateMany({
          where: {
            id: existing.reviewerId,
            currentActiveReviews: {
              lt: existing.reviewer.maximumActiveReviews,
            },
          },
          data: { currentActiveReviews: { increment: 1 } },
        });
        if (workload.count !== 1) {
          throw new ConflictException(
            "Reviewer workload limit has been reached",
          );
        }
      }
      const editor = existing.manuscript.handlingEditorId
        ? await tx.user.findUnique({
            where: { id: existing.manuscript.handlingEditorId },
            select: { id: true, email: true },
          })
        : null;
      const recordedEmails = await this.events.record(tx, {
        actor: user,
        action: `workflow.reviewer_${dto.response.toLowerCase()}`,
        entityType: "ReviewerAssignment",
        entityId: id,
        manuscriptId: existing.manuscriptId,
        versionId: existing.versionId,
        reviewRoundId: existing.reviewRound.id,
        newValues: { response: dto.response },
        title: `Reviewer response - ${existing.manuscript.manuscriptId}`,
        body:
          dto.response === "ACCEPTED"
            ? "A Reviewer accepted the invitation."
            : `A Reviewer declined: ${dto.declineReason?.trim()}`,
        recipients: editor
          ? [
              {
                userId: editor.id,
                email: editor.email,
                recipientType: "Handling Editor",
              },
            ]
          : [],
      });

      if (dto.response === "ACCEPTED") {
        const accepted = await tx.reviewerAssignment.count({
          where: {
            reviewRoundId: existing.reviewRound.id,
            active: true,
            invitationResponse: "ACCEPTED",
            confidentialityAgreementAccepted: true,
          },
        });
        if (
          existing.manuscript.status === "REVIEWERS_INVITED" &&
          accepted >= existing.reviewRound.requiredReviewCount
        ) {
          const transitioned = await this.transitions.apply(tx, {
            manuscriptId: existing.manuscriptId,
            action: "START_REVIEW",
            actor: user,
            reason: `${accepted} Reviewers accepted round ${existing.reviewRound.roundNumber}.`,
            metadata: { reviewRoundId: existing.reviewRound.id },
          });
          recordedEmails.push(...transitioned.recordedEmails);
          await tx.reviewerAssignment.updateMany({
            where: {
              reviewRoundId: existing.reviewRound.id,
              active: true,
              invitationResponse: "ACCEPTED",
            },
            data: { status: "REVIEW_IN_PROGRESS" },
          });
        } else if (existing.manuscript.status === "UNDER_REVIEW") {
          await tx.reviewerAssignment.update({
            where: { id },
            data: { status: "REVIEW_IN_PROGRESS" },
          });
        }
      }
      return { assignment, recordedEmails };
    });
    await this.events.dispatch(result.recordedEmails);
    return result.assignment;
  }

  list(user: RequestUser) {
    const where: Prisma.ReviewerAssignmentWhereInput =
      user.activeRoleKey === ROLE_KEYS.reviewer
        ? { reviewer: { userId: user.sub } }
        : user.activeRoleKey === ROLE_KEYS.handlingEditor
          ? { handlingEditorId: user.sub }
          : {
              manuscript: {
                journalId: user.journalIds.length
                  ? { in: user.journalIds }
                  : undefined,
              },
            };
    return this.prisma.reviewerAssignment.findMany({
      where,
      include: {
        reviewer: { select: { id: true, userId: true, name: true } },
        manuscript: {
          select: {
            id: true,
            manuscriptId: true,
            title: true,
            status: true,
            journal: { select: { reviewModel: true } },
          },
        },
        version: {
          select: { id: true, versionId: true, versionNumber: true },
        },
        reviewRound: {
          select: { id: true, roundNumber: true, status: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    });
  }

  private async loadRound(
    tx: Prisma.TransactionClient,
    dto: Pick<InvitationInput, "manuscriptId" | "versionId" | "reviewRoundId">,
    user: RequestUser,
  ) {
    const round = await tx.reviewRound.findFirst({
      where: {
        id: dto.reviewRoundId,
        manuscriptId: dto.manuscriptId,
        versionId: dto.versionId,
        status: { in: ["REVIEWER_SELECTION", "INVITING"] },
        manuscript: {
          status: { in: ["REVIEWER_SELECTION", "REVIEWERS_INVITED"] },
          journalId: user.journalIds.length
            ? { in: user.journalIds }
            : undefined,
          editorAssignments: {
            some: {
              editorId: user.sub,
              assignmentRole: "HANDLING_EDITOR",
              active: true,
            },
          },
        },
      },
      include: {
        version: true,
        manuscript: {
          include: {
            journal: true,
            authors: { include: { author: true } },
          },
        },
      },
      orderBy: { roundNumber: "desc" },
    });
    if (!round) throw new NotFoundException("Active review round not found");
    return round;
  }

  private async createAssignment(
    tx: Prisma.TransactionClient,
    context: {
      id: string;
      roundNumber: number;
      versionId: string;
      version: { versionId: string };
      manuscript: {
        id: string;
        manuscriptId: string | null;
        journal: {
          defaultInvitationResponseDays: number;
          defaultReviewDays: number;
        };
      };
    },
    reviewer: { id: string; name: string },
    dto: {
      invitationResponseDueAt?: string;
      reviewDueAt?: string;
      notes?: string;
    },
    user: RequestUser,
    replacementForId?: string,
  ) {
    const sequence =
      (await tx.reviewerAssignment.count({
        where: { versionId: context.versionId },
      })) + 1;
    const now = new Date();
    const responseDueAt = dto.invitationResponseDueAt
      ? new Date(dto.invitationResponseDueAt)
      : addDays(now, context.manuscript.journal.defaultInvitationResponseDays);
    const reviewDueAt = dto.reviewDueAt
      ? new Date(dto.reviewDueAt)
      : addDays(now, context.manuscript.journal.defaultReviewDays);
    if (responseDueAt <= now || reviewDueAt <= responseDueAt) {
      throw new BadRequestException(
        "Invitation and review deadlines must be chronological and in the future",
      );
    }
    return tx.reviewerAssignment.create({
      data: {
        assignmentId: formatReviewerAssignmentId(
          context.version.versionId,
          sequence,
        ),
        manuscriptId: context.manuscript.id,
        versionId: context.versionId,
        reviewRoundId: context.id,
        reviewerId: reviewer.id,
        reviewerName: reviewer.name,
        handlingEditorId: user.sub,
        invitationSentAt: now,
        invitationResponseDueAt: responseDueAt,
        reviewDueAt,
        status: "INVITATION_SENT",
        notes: dto.notes?.trim(),
        replacementForId,
        invitationTokenHash: createHash("sha256")
          .update(randomBytes(32))
          .digest("hex"),
      },
    });
  }

  private assertNoAuthorConflicts(
    manuscript: {
      createdById: string | null;
      authors: Array<{ author: { userId: string | null; email: string } }>;
    },
    reviewers: Array<{ userId: string | null; email: string }>,
  ) {
    const authorUserIds = new Set(
      manuscript.authors.flatMap(({ author }) =>
        author.userId ? [author.userId] : [],
      ),
    );
    if (manuscript.createdById) authorUserIds.add(manuscript.createdById);
    const authorEmails = new Set(
      manuscript.authors.map(({ author }) => author.email.toLowerCase()),
    );
    if (
      reviewers.some(
        (reviewer) =>
          (Boolean(reviewer.userId) && authorUserIds.has(reviewer.userId!)) ||
          authorEmails.has(reviewer.email.toLowerCase()),
      )
    ) {
      throw new BadRequestException(
        "Reviewer cannot review a manuscript they authored",
      );
    }
  }

  private assertHandlingEditor(user: RequestUser) {
    if (user.activeRoleKey !== ROLE_KEYS.handlingEditor) {
      throw new ForbiddenException(
        "The active Handling Editor workspace is required",
      );
    }
  }
}

function addDays(value: Date, days: number) {
  return new Date(value.getTime() + days * 86_400_000);
}
