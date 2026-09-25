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
  ConfirmReviewerSetDto,
    ExtendReviewerInvitationDeadlineDto,
  InviteReviewerDto,
  InviteReviewersDto,
  ReplaceReviewerDto,
  WithdrawReviewerAssignmentDto,
  ReviewerSelfWithdrawDto,
  RequestReviewDeadlineExtensionDto,
  ReviewDeadlineExtensionDecisionDto,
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

      const cleanRevisionLinks = await tx.manuscriptVersionFile.findMany({
        where: {
          manuscriptVersionId: context.versionId,
          inherited: false,
          manuscriptFile: {
            category: "CLEAN_REVISION",
            active: true,
            deletedAt: null,
            processingStatus: {
              in: ["UPLOADED", "PENDING_REVIEW", "APPROVED"],
            },
          },
        },
        select: { manuscriptFileId: true },
      });

      if (cleanRevisionLinks.length > 0) {
        const approvedAt = new Date();

        await tx.manuscriptFile.updateMany({
          where: {
            id: {
              in: cleanRevisionLinks.map((link) => link.manuscriptFileId),
            },
          },
          data: {
            visibility: "REVIEWER_VISIBLE",
            processingStatus: "APPROVED",
            reviewerApprovedAt: approvedAt,
            reviewerApprovedById: user.sub,
            metadataSanitizedAt: approvedAt,
            metadataSanitizationNote:
              "Handling Editor approved the clean revised manuscript for anonymous peer review.",
          },
        });
      }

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

      const draftAssignments =
        await tx.reviewerAssignment.findMany({
          where: {
            reviewRoundId: context.id,
            reviewerId: {
              in: reviewers.map((reviewer) => reviewer.id),
            },
            status: "DRAFT",
            active: false,
          },
        });

      const draftByReviewerId = new Map(
        draftAssignments.map((assignment) => [
          assignment.reviewerId,
          assignment,
        ]),
      );
      const assignments = [];
      const recordedEmails: RecordedEmail[] = [];
      for (const reviewer of reviewers) {
        const draftAssignment = draftByReviewerId.get(reviewer.id);

        const assignment = draftAssignment
          ? await this.activateDraftAssignment(
              tx,
              draftAssignment,
              context,
              dto,
            )
          : await this.createAssignment(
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
                title: `Review Invitation - Manuscript ${context.manuscript.manuscriptId} | Journal of Economy and its Applications`,
                body: [
                  `Dear ${reviewer.name},`,
                  "",
                  `We would like to invite you to review the manuscript entitled "${context.manuscript.title}" submitted to the Journal of Economy and its Applications (JEA).`,
                  "",
                  "Based on your academic expertise and research background, we believe that your evaluation would provide valuable insight into the quality and scientific contribution of this manuscript.",
                  "",
                  `Manuscript ID: ${context.manuscript.manuscriptId}`,
                  `Title: ${context.manuscript.title}`,
                  "",
                  `We kindly ask you to accept or decline this review invitation by ${assignment.invitationResponseDueAt ? assignment.invitationResponseDueAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "the deadline shown in your reviewer workspace"}.`,
                  "",
                  "If you accept the invitation, your review deadline will be calculated from the date of acceptance and displayed in your reviewer workspace.",
                  "",
                  "Before accepting the assignment, please confirm that you have no conflict of interest and that you agree to maintain the confidentiality of the manuscript and the peer-review process.",
                  "",
                  "Please access your reviewer account to respond to this invitation and, if accepted, to access the manuscript and submit your review.",
                  "",
                  "Thank you for considering this invitation and for your contribution to the peer-review process of the Journal of Economy and its Applications.",
                  "",
                  "Kind regards,",
                  "Editorial Office",
                  "Journal of Economy and its Applications (JEA)",
                ].join("\n"),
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

  async confirmReviewerSet(
    dto: ConfirmReviewerSetDto,
    user: RequestUser,
  ) {
    this.assertHandlingEditor(user);

    const reviewerIds = [...new Set(dto.reviewerIds)];

    const result = await this.prisma.$transaction(async (tx) => {
      const context = await this.loadRound(tx, dto, user);
        const retainedAssignmentCount =
          await tx.reviewerAssignment.count({
            where: {
              reviewRoundId: context.id,
              active: true,
              status: {
                notIn: ["DECLINED", "CANCELLED"],
              },
            },
          });

        const reviewersStillNeeded = Math.max(
          0,
          context.requiredReviewCount - retainedAssignmentCount,
        );

        if (reviewerIds.length < reviewersStillNeeded) {
          throw new BadRequestException(
            `${reviewersStillNeeded} additional Reviewer${reviewersStillNeeded === 1 ? "" : "s"} required to satisfy the review round`,
          );
        }

      const reviewers = await tx.reviewer.findMany({
        where: {
          id: {
            in: reviewerIds,
          },
          active: true,
          blacklisted: false,
          deletedAt: null,
        },
      });

      if (reviewers.length !== reviewerIds.length) {
        throw new BadRequestException(
          "One or more selected Reviewers are unavailable",
        );
      }

      this.assertNoAuthorConflicts(
        context.manuscript,
        reviewers,
      );
        // Auto-expire stale Reviewer invitations before determining
        // which Reviewers already have an active assignment in this round.
        await tx.reviewerAssignment.updateMany({
          where: {
            reviewRoundId: context.id,
            active: true,
            status: {
              in: ["INVITATION_PENDING", "INVITATION_SENT"],
            },
            invitationResponse: "NO_RESPONSE",
            invitationResponseDueAt: {
              lt: new Date(),
            },
          },
          data: {
            status: "NO_RESPONSE",
            active: false,
            declineReason: "Invitation expired without a response.",
          },
        });


      const activeAssignments =
        await tx.reviewerAssignment.findMany({
          where: {
            reviewRoundId: context.id,
            reviewerId: {
              in: reviewerIds,
            },
            active: true,
            status: {
              notIn: ["DECLINED", "CANCELLED", "COMPLETED"],
            },
          },
        });

      const activeByReviewerId = new Map(
        activeAssignments.map((assignment) => [
          assignment.reviewerId,
          assignment,
        ]),
      );
      const draftAssignments =
        await tx.reviewerAssignment.findMany({
          where: {
            reviewRoundId: context.id,
            status: "DRAFT",
            active: false,
          },
        });

      const draftByReviewerId = new Map(
        draftAssignments.map((assignment) => [
          assignment.reviewerId,
          assignment,
        ]),
      );

      const assignments = [];
      const recordedEmails: RecordedEmail[] = [];

      for (const reviewer of reviewers) {
        const activeAssignment = activeByReviewerId.get(reviewer.id);
        const draft = draftByReviewerId.get(reviewer.id);

        let continuation = false;
        let assignment = activeAssignment;

        if (!assignment && draft?.sourceReviewerAssignmentId) {
          const sourceAssignment = await tx.reviewerAssignment.findUnique({
            where: {
              id: draft.sourceReviewerAssignmentId,
            },
            select: {
              invitationResponse: true,
              invitationResponseAt: true,
              conflictOfInterestDeclaration: true,
              confidentialityAgreementAccepted: true,
            },
          });

          if (
            sourceAssignment?.invitationResponse === "ACCEPTED" &&
            sourceAssignment.confidentialityAgreementAccepted
          ) {
            const now = new Date();

            const reviewDueAt = dto.reviewDueAt
              ? new Date(dto.reviewDueAt)
              : addDays(
                  now,
                  context.manuscript.journal.defaultReviewDays,
                );

            if (reviewDueAt <= now) {
              throw new BadRequestException(
                "Review deadline must be in the future",
              );
            }

            const workload = await tx.reviewer.updateMany({
              where: {
                id: reviewer.id,
                currentActiveReviews: {
                  lt: reviewer.maximumActiveReviews,
                },
              },
              data: {
                currentActiveReviews: {
                  increment: 1,
                },
              },
            });

            if (workload.count !== 1) {
              throw new ConflictException(
                "Reviewer workload limit has been reached",
              );
            }

            assignment = await tx.reviewerAssignment.update({
              where: {
                id: draft.id,
              },
              data: {
                active: true,
                status: "REVIEW_IN_PROGRESS",
                invitationResponse: "ACCEPTED",
                invitationResponseAt:
                  sourceAssignment.invitationResponseAt ?? now,
                invitationSentAt: null,
                invitationResponseDueAt: null,
                invitationTokenHash: null,
                conflictOfInterestDeclaration:
                  sourceAssignment.conflictOfInterestDeclaration,
                confidentialityAgreementAccepted: true,
                reviewDueAt,
                notes:
                  dto.notes?.trim() ??
                  "Continued Reviewer assignment for revised manuscript.",
              },
            });

            continuation = true;
          }
        }

        if (!assignment) {
          assignment = draft
            ? await this.activateDraftAssignment(
                tx,
                draft,
                context,
                dto,
              )
            : await this.createAssignment(
                tx,
                context,
                reviewer,
                dto,
                user,
              );
        }

        assignments.push(assignment);

        if (!activeAssignment) {
          if (continuation) {
            recordedEmails.push(
              ...(await this.events.record(tx, {
                actor: user,
                action: "workflow.reviewer_re_review_assigned",
                entityType: "ReviewerAssignment",
                entityId: assignment.id,
                manuscriptId: context.manuscript.id,
                versionId: context.versionId,
                reviewRoundId: context.id,
                newValues: {
                  assignmentId: assignment.assignmentId,
                  reviewerId: reviewer.id,
                  roundNumber: context.roundNumber,
                  sourceReviewerAssignmentId:
                    draft?.sourceReviewerAssignmentId,
                },
                title: `Revised Manuscript Ready for Re-review - ${context.manuscript.manuscriptId}`,
                body: [
                  "Dear Reviewer,",
                  "",
                  `A revised version of "${context.manuscript.title}" has been submitted and is now ready for your re-review.`,
                  "",
                  `Manuscript ID: ${context.manuscript.manuscriptId}`,
                  `Review Round: ${context.roundNumber}`,
                  "",
                  "As a reviewer of the previous version, you have been assigned to evaluate the revised manuscript in this review round.",
                  "",
                  "Please access your Reviewer workspace to review the revised version, consider the authors' responses to the previous comments, and submit your updated review report.",
                  "",
                  "Thank you for your continued contribution to the peer-review process.",
                  "",
                  "Kind regards,",
                  "Editorial Office",
                  "Journal of Economy and its Applications",
                ].join("\n"),
                recipients: [
                  {
                    userId: reviewer.userId ?? undefined,
                    email: reviewer.email,
                    recipientType: "REVIEWER",
                  },
                ],
              })),
            );
          } else {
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
                  reviewerId: reviewer.id,
                  roundNumber: context.roundNumber,
                },
                title: `Review Invitation - Manuscript ${context.manuscript.manuscriptId} | Journal of Economy and its Applications`,
                body: [
                  `Dear ${reviewer.name},`,
                  "",
                  `We would like to invite you to review the manuscript entitled "${context.manuscript.title}" submitted to the Journal of Economy and its Applications (JEA).`,
                  "",
                  "Based on your academic expertise and research background, we believe that your evaluation would provide valuable insight into the quality and scientific contribution of this manuscript.",
                  "",
                  `Manuscript ID: ${context.manuscript.manuscriptId}`,
                  `Title: ${context.manuscript.title}`,
                  "",
                  `We kindly ask you to accept or decline this review invitation by ${
                    assignment.invitationResponseDueAt
                      ? assignment.invitationResponseDueAt.toLocaleDateString(
                          "en-GB",
                          {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                            timeZone: "UTC",
                          },
                        )
                      : "the deadline shown in your reviewer workspace"
                  }.`,
                  "",
                  "If you accept the invitation, your review deadline will be calculated from the date of acceptance and displayed in your reviewer workspace.",
                  "",
                  "Before accepting the assignment, please confirm that you have no conflict of interest and that you agree to maintain the confidentiality of the manuscript and the peer-review process.",
                  "",
                  "Please access your reviewer account to respond to this invitation and, if accepted, to access the manuscript and submit your review.",
                  "",
                  "Thank you for considering this invitation and for your contribution to the peer-review process of the Journal of Economy and its Applications.",
                  "",
                  "Kind regards,",
                  "Editorial Office",
                  "Journal of Economy and its Applications (JEA)",
                ].join("\n"),
                recipients: [
                  {
                    userId: reviewer.userId ?? undefined,
                    email: reviewer.email,
                    recipientType: "REVIEWER",
                  },
                ],
              })),
            );
          }
        }
      }
      const selectedReviewerIds = new Set(reviewerIds);

      const unusedDraftIds = draftAssignments
        .filter(
          (assignment) =>
            !selectedReviewerIds.has(assignment.reviewerId) ||
            activeByReviewerId.has(assignment.reviewerId),
        )
        .map((assignment) => assignment.id);
      if (unusedDraftIds.length) {
        await tx.reviewerAssignment.updateMany({
          where: {
            id: {
              in: unusedDraftIds,
            },
            status: "DRAFT",
            active: false,
          },
          data: {
            status: "CANCELLED",
            cancelledAt: new Date(),
            notes:
              "Removed from the final Reviewer set before invitations were sent.",
          },
        });
      }

      const invitationCount =
        await tx.reviewerAssignment.count({
          where: {
            reviewRoundId: context.id,
            active: true,
            status: {
              notIn: ["DECLINED", "CANCELLED"],
            },
          },
        });

      if (invitationCount < context.requiredReviewCount) {
        throw new ConflictException(
          "The final Reviewer set does not satisfy the required review count",
        );
      }

      if (context.manuscript.status === "REVIEWER_SELECTION") {
        const acceptedCount =
          await tx.reviewerAssignment.count({
            where: {
              reviewRoundId: context.id,
              active: true,
              invitationResponse: "ACCEPTED",
              confidentialityAgreementAccepted: true,
            },
          });

        if (acceptedCount >= context.requiredReviewCount) {
          const transitioned =
            await this.transitions.apply(tx, {
              manuscriptId: context.manuscript.id,
              action: "START_REVIEW",
              actor: user,
              reason: `${acceptedCount} Reviewers continued or accepted round ${context.roundNumber}.`,
              metadata: {
                reviewRoundId: context.id,
                reviewerContinuity: true,
              },
            });

          recordedEmails.push(
            ...transitioned.recordedEmails,
          );
        } else {
          const transitioned =
            await this.transitions.apply(tx, {
              manuscriptId: context.manuscript.id,
              action: "SEND_REVIEWER_INVITATIONS",
              actor: user,
              reason: `${invitationCount} Reviewer assignments confirmed for round ${context.roundNumber}; new Reviewer response required.`,
              metadata: {
                reviewRoundId: context.id,
              },
            });

          recordedEmails.push(
            ...transitioned.recordedEmails,
          );
        }
      }
      return {
        assignments,
        recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);

    return result.assignments;
  }
  async withdraw(
    id: string,
    dto: WithdrawReviewerAssignmentDto,
    user: RequestUser,
  ) {
    this.assertHandlingEditor(user);

    const result = await this.prisma.$transaction(async (tx) => {
      const assignment = await tx.reviewerAssignment.findFirst({
        where: {
          id,
          active: true,
          handlingEditorId: user.sub,
          manuscript: {
            journalId: user.journalIds.length
              ? { in: user.journalIds }
              : undefined,
          },
        },
        include: {
          reviewer: true,
          reviewRound: true,
          manuscript: {
            select: {
              id: true,
              manuscriptId: true,
              title: true,
              status: true,
              currentVersionId: true,
              journalId: true,
            },
          },
        },
      });

      if (!assignment?.reviewRound) {
        throw new NotFoundException("Reviewer assignment not found");
      }

      if (
        assignment.reviewSubmittedAt ||
        ["SUBMITTED", "COMPLETED", "CANCELLED"].includes(assignment.status)
      ) {
        throw new ConflictException(
          "A submitted or completed Reviewer assignment cannot be withdrawn",
        );
      }

      const reason = dto.reason.trim();

      if (!reason) {
        throw new BadRequestException("A withdrawal reason is required");
      }

      const now = new Date();
      const wasAccepted = assignment.invitationResponse === "ACCEPTED";

      const withdrawn = await tx.reviewerAssignment.update({
        where: { id: assignment.id },
        data: {
          active: false,
          status: "CANCELLED",
          invitationResponse: "WITHDRAWN",
          cancelledAt: now,
          declineReason: reason,
          notes: assignment.notes
            ? `${assignment.notes}\nWithdrawn by Handling Editor: ${reason}`
            : `Withdrawn by Handling Editor: ${reason}`,
        },
      });

      if (wasAccepted) {
        await tx.reviewer.updateMany({
          where: {
            id: assignment.reviewerId,
            currentActiveReviews: { gt: 0 },
          },
          data: {
            currentActiveReviews: { decrement: 1 },
          },
        });
      }

      const remainingAssignments =
        await tx.reviewerAssignment.count({
          where: {
            reviewRoundId: assignment.reviewRound.id,
            active: true,
            status: { notIn: ["DECLINED", "CANCELLED"] },
          },
        });

      let returnedToReviewerSelection = false;

      if (
        remainingAssignments < assignment.reviewRound.requiredReviewCount &&
        [
          "UNDER_REVIEW",
          "REVIEWS_PARTIALLY_RECEIVED",
          "REVIEWERS_INVITED",
        ].includes(assignment.manuscript.status)
      ) {
        await tx.manuscript.update({
          where: { id: assignment.manuscript.id },
          data: {
            status: "REVIEWER_SELECTION",
            updatedById: user.sub,
          },
        });

        await tx.reviewRound.update({
          where: { id: assignment.reviewRound.id },
          data: {
            status: "REVIEWER_SELECTION",
            completedAt: null,
          },
        });

        await tx.manuscriptStatusHistory.create({
          data: {
            manuscriptId: assignment.manuscript.id,
            versionId: assignment.manuscript.currentVersionId,
            previousStatus: assignment.manuscript.status,
            newStatus: "REVIEWER_SELECTION",
            changedById: user.sub,
            reason:
              `Reviewer assignment ${assignment.assignmentId} was withdrawn by the Handling Editor. ` +
              `Remaining active Reviewer assignments: ${remainingAssignments}/${assignment.reviewRound.requiredReviewCount}.`,
          },
        });

        returnedToReviewerSelection = true;
      }

      const recordedEmails = await this.events.record(tx, {
        actor: user,
        action: "workflow.reviewer_assignment_withdrawn",
        entityType: "ReviewerAssignment",
        entityId: assignment.id,
        manuscriptId: assignment.manuscriptId,
        versionId: assignment.versionId,
        reviewRoundId: assignment.reviewRound.id,
        journalId: assignment.manuscript.journalId,
        previousValues: {
          assignmentId: assignment.assignmentId,
          reviewerId: assignment.reviewerId,
          status: assignment.status,
          invitationResponse: assignment.invitationResponse,
          active: assignment.active,
        },
        newValues: {
          status: "CANCELLED",
          invitationResponse: "WITHDRAWN",
          active: false,
          reason,
          returnedToReviewerSelection,
          remainingAssignments,
        },
        title:
          `Reviewer Assignment Withdrawn - Manuscript ${assignment.manuscript.manuscriptId}`,
        body: [
          `Dear ${assignment.reviewer.name},`,
          "",
          `Your Reviewer assignment for manuscript ${assignment.manuscript.manuscriptId} has been withdrawn by the Handling Editor.`,
          "",
          `Manuscript ID: ${assignment.manuscript.manuscriptId}`,
          `Title: ${assignment.manuscript.title}`,
          "",
          `Reason: ${reason}`,
          "",
          "No further review action is required for this assignment.",
          "",
          "Kind regards,",
          "JEA Journal Management System",
          "Journal of Economy and its Applications",
        ].join("\n"),
        recipients: assignment.reviewer.email
          ? [
              {
                userId: assignment.reviewer.userId ?? undefined,
                email: assignment.reviewer.email,
                recipientType: "Reviewer",
              },
            ]
          : [],
      });

      return {
        withdrawn,
        recordedEmails,
        returnedToReviewerSelection,
        remainingAssignments,
      };
    });

    await this.events.dispatch(result.recordedEmails);

    return {
      assignment: result.withdrawn,
      returnedToReviewerSelection: result.returnedToReviewerSelection,
      remainingAssignments: result.remainingAssignments,
    };
  }

  async reviewerWithdraw(
    id: string,
    dto: ReviewerSelfWithdrawDto,
    user: RequestUser,
  ) {
    if (user.activeRoleKey !== ROLE_KEYS.reviewer) {
      throw new ForbiddenException(
        "The active Reviewer workspace is required",
      );
    }

    const comment = dto.comment.trim();

    if (!comment) {
      throw new BadRequestException(
        "An explanation for the withdrawal is required",
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      let assignment = await tx.reviewerAssignment.findFirst({
        where: {
          id,
          active: true,
          reviewer: {
            userId: user.sub,
            active: true,
          },
        },
        include: {
          reviewer: true,
          reviewRound: true,
          manuscript: {
            select: {
              id: true,
              manuscriptId: true,
              title: true,
              status: true,
              currentVersionId: true,
              journalId: true,
              handlingEditorId: true,
            },
          },
        },
      });

      if (!assignment?.reviewRound) {
        throw new NotFoundException("Reviewer assignment not found");
      }

      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(
          hashtext(${`review-round:${assignment.reviewRound.id}`})
        )
      `;

      assignment = await tx.reviewerAssignment.findFirst({
        where: {
          id,
          active: true,
          reviewer: {
            userId: user.sub,
            active: true,
          },
        },
        include: {
          reviewer: true,
          reviewRound: true,
          manuscript: {
            select: {
              id: true,
              manuscriptId: true,
              title: true,
              status: true,
              currentVersionId: true,
              journalId: true,
              handlingEditorId: true,
            },
          },
        },
      });

      if (!assignment?.reviewRound) {
        throw new NotFoundException("Reviewer assignment not found");
      }

      if (assignment.invitationResponse !== "ACCEPTED") {
        throw new ConflictException(
          "Only an accepted Reviewer assignment can be withdrawn",
        );
      }

      if (
        ![
          "ACCEPTED",
          "REVIEW_IN_PROGRESS",
          "DUE_SOON",
          "OVERDUE",
        ].includes(assignment.status)
      ) {
        throw new ConflictException(
          "This Reviewer assignment can no longer be withdrawn",
        );
      }

      if (assignment.reviewSubmittedAt) {
        throw new ConflictException(
          "A submitted review cannot be withdrawn",
        );
      }

      const now = new Date();

      const withdrawn = await tx.reviewerAssignment.update({
        where: {
          id: assignment.id,
        },
        data: {
          active: false,
          status: "CANCELLED",
          invitationResponse: "WITHDRAWN",
          cancelledAt: now,
          withdrawalReason: dto.reason,
          withdrawalComment: comment,
          withdrawnAt: now,
          withdrawnById: user.sub,
        },
      });

      await tx.reviewer.updateMany({
        where: {
          id: assignment.reviewerId,
          currentActiveReviews: {
            gt: 0,
          },
        },
        data: {
          currentActiveReviews: {
            decrement: 1,
          },
        },
      });

      const remainingAssignments =
        await tx.reviewerAssignment.count({
          where: {
            reviewRoundId: assignment.reviewRound.id,
            active: true,
            status: {
              notIn: ["DECLINED", "CANCELLED"],
            },
          },
        });

      let returnedToReviewerSelection = false;

      if (
        remainingAssignments <
          assignment.reviewRound.requiredReviewCount &&
        [
          "UNDER_REVIEW",
          "REVIEWS_PARTIALLY_RECEIVED",
          "REVIEWERS_INVITED",
        ].includes(assignment.manuscript.status)
      ) {
        await tx.manuscript.update({
          where: {
            id: assignment.manuscript.id,
          },
          data: {
            status: "REVIEWER_SELECTION",
            updatedById: user.sub,
          },
        });

        await tx.reviewRound.update({
          where: {
            id: assignment.reviewRound.id,
          },
          data: {
            status: "REVIEWER_SELECTION",
            completedAt: null,
          },
        });

        await tx.manuscriptStatusHistory.create({
          data: {
            manuscriptId: assignment.manuscript.id,
            versionId: assignment.manuscript.currentVersionId,
            previousStatus: assignment.manuscript.status,
            newStatus: "REVIEWER_SELECTION",
            changedById: user.sub,
            reason:
              `Reviewer ${assignment.reviewer.name} withdrew from assignment ` +
              `${assignment.assignmentId} after accepting the review. ` +
              `Remaining active Reviewer assignments: ` +
              `${remainingAssignments}/${assignment.reviewRound.requiredReviewCount}.`,
          },
        });

        returnedToReviewerSelection = true;
      }

      const editor = assignment.manuscript.handlingEditorId
        ? await tx.user.findUnique({
            where: {
              id: assignment.manuscript.handlingEditorId,
            },
            select: {
              id: true,
              email: true,
            },
          })
        : null;

      const recordedEmails = await this.events.record(tx, {
        actor: user,
        action: "workflow.reviewer_self_withdrawn",
        entityType: "ReviewerAssignment",
        entityId: assignment.id,
        manuscriptId: assignment.manuscriptId,
        versionId: assignment.versionId,
        reviewRoundId: assignment.reviewRound.id,
        journalId: assignment.manuscript.journalId,

        previousValues: {
          assignmentId: assignment.assignmentId,
          reviewerId: assignment.reviewerId,
          status: assignment.status,
          invitationResponse: assignment.invitationResponse,
          active: assignment.active,
        },

        newValues: {
          status: "CANCELLED",
          invitationResponse: "WITHDRAWN",
          active: false,
          withdrawalReason: dto.reason,
          withdrawalComment: comment,
          withdrawnAt: now,
          withdrawnById: user.sub,
          returnedToReviewerSelection,
          remainingAssignments,
        },

        title:
          `Reviewer Withdrew from Review - Manuscript ${assignment.manuscript.manuscriptId}`,

        body: [
          "Dear Handling Editor,",
          "",
          `${assignment.reviewer.name} has withdrawn from the review of manuscript ${assignment.manuscript.manuscriptId} after previously accepting the assignment.`,
          "",
          `Manuscript ID: ${assignment.manuscript.manuscriptId}`,
          `Title: ${assignment.manuscript.title}`,
          "",
          `Reason category: ${formatReviewerWithdrawalReason(dto.reason)}`,
          "",
          "Reviewer explanation:",
          comment,
          "",
          returnedToReviewerSelection
            ? "The manuscript has been returned to Reviewer Selection because the number of active Reviewer assignments is now below the required review count."
            : "Please review the current Reviewer assignments and determine whether a replacement Reviewer is required.",
          "",
          "Kind regards,",
          "JEA Journal Management System",
          "Journal of Economy and its Applications",
        ].join("\n"),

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

      return {
        withdrawn,
        recordedEmails,
        returnedToReviewerSelection,
        remainingAssignments,
      };
    });

    await this.events.dispatch(result.recordedEmails);

    return {
      assignment: result.withdrawn,
      returnedToReviewerSelection:
        result.returnedToReviewerSelection,
      remainingAssignments:
        result.remainingAssignments,
    };
  }
  async replace(id: string, dto: ReplaceReviewerDto, user: RequestUser) {
    this.assertHandlingEditor(user);
    const result = await this.prisma.$transaction(async (tx) => {
      const previous = await tx.reviewerAssignment.findFirst({
        where: {
          id,
          OR: [
            { active: true },
            { status: "DECLINED" },
            { status: "DRAFT", active: false },
          ],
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
      if (!previous.active) {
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
      }
      if (previous.status === "DRAFT") {
        const sequence =
          (await tx.reviewerAssignment.count({
            where: {
              versionId: previous.versionId,
            },
          })) + 1;

        const replacement = await tx.reviewerAssignment.create({
          data: {
            assignmentId: formatReviewerAssignmentId(
              previous.reviewRound.version.versionId,
              sequence,
            ),
            manuscriptId: previous.manuscriptId,
            versionId: previous.versionId,
            reviewRoundId: previous.reviewRound.id,
            reviewerId: reviewer.id,
            reviewerName: reviewer.name,
            handlingEditorId: user.sub,
            status: "DRAFT",
            active: false,
            notes: reason,
            replacementForId: previous.id,
          },
        });

        const recordedEmails = await this.events.record(tx, {
          actor: user,
          action: "workflow.reviewer_preselection_replaced",
          entityType: "ReviewerAssignment",
          entityId: replacement.id,
          manuscriptId: previous.manuscriptId,
          versionId: previous.versionId,
          reviewRoundId: previous.reviewRound.id,
          previousValues: {
            assignmentId: previous.assignmentId,
            reviewerId: previous.reviewerId,
          },
          newValues: {
            assignmentId: replacement.assignmentId,
            reviewerId: reviewer.id,
            status: "DRAFT",
          },
          title: `Reviewer preselection changed - ${previous.reviewRound.manuscript.manuscriptId}`,
          body:
            "A preselected Reviewer was replaced before invitations were sent.",
          recipients: [],
        });

        return {
          replacement,
          recordedEmails,
        };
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

  async extendInvitationDeadline(
    id: string,
    dto: ExtendReviewerInvitationDeadlineDto,
    user: RequestUser,
  ) {
    this.assertHandlingEditor(user);

    const newDueAt = new Date(dto.invitationResponseDueAt);
    const now = new Date();

    if (Number.isNaN(newDueAt.getTime()) || newDueAt <= now) {
      throw new BadRequestException(
        "The new invitation response deadline must be in the future",
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const assignment = await tx.reviewerAssignment.findFirst({
        where: {
          id,
          handlingEditorId: user.sub,
          invitationResponse: "NO_RESPONSE",
          status: {
            in: ["INVITATION_PENDING", "INVITATION_SENT", "NO_RESPONSE"],
          },
          manuscript: {
            journalId: user.journalIds.length
              ? { in: user.journalIds }
              : undefined,
          },
        },
        include: {
          reviewer: true,
          manuscript: {
            select: {
              manuscriptId: true,
              title: true,
            },
          },
        },
      });

      if (!assignment) {
        throw new NotFoundException(
          "Reviewer invitation eligible for extension was not found",
        );
      }

      const previousDueAt = assignment.invitationResponseDueAt;

      const updated = await tx.reviewerAssignment.update({
        where: {
          id: assignment.id,
        },
        data: {
          active: true,
          status: "INVITATION_SENT",
          invitationResponseDueAt: newDueAt,
          declineReason: null,
        },
      });

      const recordedEmails = await this.events.record(tx, {
        actor: user,
        action: "workflow.reviewer_invitation_deadline_extended",
        entityType: "ReviewerAssignment",
        entityId: assignment.id,
        manuscriptId: assignment.manuscriptId,
        versionId: assignment.versionId,
        reviewRoundId: assignment.reviewRoundId ?? undefined,
        previousValues: {
          invitationResponseDueAt: previousDueAt,
        },
        newValues: {
          invitationResponseDueAt: newDueAt,
          status: "INVITATION_SENT",
          active: true,
        },
        title:
          `Review Invitation Deadline Extended - Manuscript ${assignment.manuscript.manuscriptId}`,
        body: [
          `Dear ${assignment.reviewer.name},`,
          "",
          `The deadline to respond to your review invitation for manuscript ${assignment.manuscript.manuscriptId} has been extended.`,
          "",
          `Title: ${assignment.manuscript.title}`,
          "",
          `New response deadline: ${newDueAt.toLocaleDateString("en-GB", {
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}.`,
          "",
          "Please access your Reviewer workspace to accept or decline the invitation.",
          "",
          "Kind regards,",
          "Editorial Office",
          "Journal of Economy and its Applications (JEA)",
        ].join("\n"),
        recipients: [
          {
            userId: assignment.reviewer.userId ?? undefined,
            email: assignment.reviewer.email,
            recipientType: "Reviewer",
          },
        ],
      });

      return {
        assignment: updated,
        recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);

    return result.assignment;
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
            active: false,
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
              journal: {
                select: {
                  defaultReviewDays: true,
                },
              },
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
              journal: {
                select: {
                  defaultReviewDays: true,
                },
              },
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
      const responseAt = new Date();


      const acceptedReviewDueAt =

        dto.response === "ACCEPTED"

          ? addDays(

              responseAt,

              existing.manuscript.journal.defaultReviewDays,

            )

          : undefined;


      const responseUpdate = await tx.reviewerAssignment.updateMany({
        where: {
          id,
          active: true,
          status: { in: ["INVITATION_PENDING", "INVITATION_SENT"] },
          invitationResponse: "NO_RESPONSE",
        },
        data: {
          invitationResponse: dto.response,
          invitationResponseAt: responseAt,
          conflictOfInterestDeclaration:
            dto.conflictOfInterestDeclaration.trim(),
          confidentialityAgreementAccepted:
            dto.response === "ACCEPTED" && dto.confidentialityAgreementAccepted,
            ...(dto.response === "ACCEPTED"
              ? { reviewDueAt: acceptedReviewDueAt }
              : {}),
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

        if (existing.replacementForId) {
          const replacedAssignment =
            await tx.reviewerAssignment.findUnique({
              where: { id: existing.replacementForId },
              select: {
                id: true,
                reviewerId: true,
                invitationResponse: true,
                active: true,
              },
            });

          if (replacedAssignment?.active) {
            await tx.reviewerAssignment.update({
              where: { id: replacedAssignment.id },
              data: {
                active: false,
                status: "CANCELLED",
                cancelledAt: new Date(),
                declineReason:
                  "Replaced after the replacement Reviewer accepted the invitation.",
              },
            });

            if (
              replacedAssignment.invitationResponse === "ACCEPTED"
            ) {
              await tx.reviewer.update({
                where: { id: replacedAssignment.reviewerId },
                data: {
                  currentActiveReviews: { decrement: 1 },
                },
              });
            }
          }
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
        title: `Reviewer Response - Manuscript ${existing.manuscript.manuscriptId}`,
        body:
          dto.response === "ACCEPTED"
            ? [
                "Dear Handling Editor,",
                "",
                `${existing.reviewer.name} has accepted the invitation to review manuscript ${existing.manuscript.manuscriptId}.`,
                "",
                "The Reviewer may now proceed with the peer-review assignment according to the review deadline shown in the system.",
                "",
                "Kind regards,",
                "JEA Journal Management System",
                "Journal of Economy and its Applications",
              ].join("\n")
            : [
                "Dear Handling Editor,",
                "",
                `${existing.reviewer.name} has declined the invitation to review manuscript ${existing.manuscript.manuscriptId}.`,
                "",
                `Reason: ${formatReviewerDeclineReason(dto.declineReason?.trim())}`,
                "",
                "Please review the current Reviewer assignments and, if necessary, invite an alternative Reviewer.",
                "",
                "Kind regards,",
                "JEA Journal Management System",
                "Journal of Economy and its Applications",
              ].join("\n"),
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

  async requestDeadlineExtension(
    id: string,
    dto: RequestReviewDeadlineExtensionDto,
    user: RequestUser,
  ) {
    if (user.activeRoleKey !== ROLE_KEYS.reviewer) {
      throw new ForbiddenException(
        "The active Reviewer workspace is required",
      );
    }

    const assignment = await this.prisma.reviewerAssignment.findFirst({
      where: {
        id,
        active: true,
        reviewer: {
          userId: user.sub,
          active: true,
        },
      },
      include: {
        reviewer: true,
        manuscript: {
          select: {
            id: true,
            manuscriptId: true,
            handlingEditorId: true,
          },
        },
      },
    });

    if (!assignment) {
      throw new NotFoundException("Assignment not found");
    }

    if (
      assignment.invitationResponse !== "ACCEPTED" ||
      assignment.reviewSubmittedAt ||
      !["ACCEPTED", "REVIEW_IN_PROGRESS"].includes(assignment.status)
    ) {
      throw new ConflictException(
        "A deadline extension can only be requested for an active accepted review",
      );
    }

    if (!assignment.reviewDueAt) {
      throw new BadRequestException("Review deadline is not set");
    }

    const now = new Date();
    const currentDeadlineEnd = endOfUtcDay(assignment.reviewDueAt);

    if (now > currentDeadlineEnd) {
      throw new ConflictException(
        "The current review deadline has already passed",
      );
    }

    const requestedDueAt = endOfUtcDay(new Date(dto.requestedDueAt));

    if (Number.isNaN(requestedDueAt.getTime())) {
      throw new BadRequestException("Requested due date is invalid");
    }

    if (requestedDueAt <= currentDeadlineEnd) {
      throw new BadRequestException(
        "Requested due date must be after the current review deadline",
      );
    }

    const reason = dto.reason.trim();

    if (!reason) {
      throw new BadRequestException(
        "A reason for the extension request is required",
      );
    }

    const existingPending =
      await this.prisma.reviewDeadlineExtensionRequest.findFirst({
        where: {
          reviewerAssignmentId: assignment.id,
          status: "PENDING",
        },
        select: { id: true },
      });

    if (existingPending) {
      throw new ConflictException(
        "A deadline extension request is already pending",
      );
    }

    const request =
      await this.prisma.reviewDeadlineExtensionRequest.create({
        data: {
          reviewerAssignmentId: assignment.id,
          requestedById: user.sub,
          currentDueAt: assignment.reviewDueAt,
          requestedDueAt,
          reason,
          status: "PENDING",
        },
      });

    const editor = assignment.manuscript.handlingEditorId
      ? await this.prisma.user.findUnique({
          where: { id: assignment.manuscript.handlingEditorId },
          select: { id: true, email: true },
        })
      : null;

    const recordedEmails = await this.events.record(this.prisma, {
      actor: user,
      action: "workflow.review_deadline_extension_requested",
      entityType: "ReviewDeadlineExtensionRequest",
      entityId: request.id,
      manuscriptId: assignment.manuscriptId,
      versionId: assignment.versionId,
      reviewRoundId: assignment.reviewRoundId ?? undefined,
      newValues: {
        currentDueAt: assignment.reviewDueAt,
        requestedDueAt,
        reason,
      },
      title: `Review deadline extension request - ${assignment.manuscript.manuscriptId}`,
      body: `A Reviewer requested an extension of the review deadline to ${requestedDueAt.toISOString().slice(0, 10)}.`,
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

    await this.events.dispatch(recordedEmails);

    return request;
  }

  async approveDeadlineExtension(
    id: string,
    requestId: string,
    dto: ReviewDeadlineExtensionDecisionDto,
    user: RequestUser,
  ) {
    this.assertHandlingEditor(user);

    const result = await this.prisma.$transaction(async (tx) => {
      const assignment = await tx.reviewerAssignment.findFirst({
        where: {
          id,
          active: true,
          handlingEditorId: user.sub,
        },
        include: {
          reviewer: {
            select: {
              user: {
                select: {
                  id: true,
                  email: true,
                },
              },
            },
          },
          manuscript: {
            select: {
              manuscriptId: true,
            },
          },
        },
      });

      if (!assignment) {
        throw new NotFoundException("Assignment not found");
      }

      if (assignment.reviewSubmittedAt) {
        throw new ConflictException("The review has already been submitted");
      }

      const request =
        await tx.reviewDeadlineExtensionRequest.findFirst({
          where: {
            id: requestId,
            reviewerAssignmentId: assignment.id,
            status: "PENDING",
          },
        });

      if (!request) {
        throw new NotFoundException(
          "Pending deadline extension request not found",
        );
      }

      const now = new Date();

      const updatedRequest =
        await tx.reviewDeadlineExtensionRequest.update({
          where: { id: request.id },
          data: {
            status: "APPROVED",
            decidedById: user.sub,
            decidedAt: now,
            decisionNote: dto.decisionNote?.trim() || null,
          },
        });

      await tx.reviewerAssignment.update({
        where: { id: assignment.id },
        data: {
          reviewDueAt: request.requestedDueAt,
        },
      });

      const recordedEmails = await this.events.record(tx, {
        actor: user,
        action: "workflow.review_deadline_extension_approved",
        entityType: "ReviewDeadlineExtensionRequest",
        entityId: request.id,
        manuscriptId: assignment.manuscriptId,
        versionId: assignment.versionId,
        reviewRoundId: assignment.reviewRoundId ?? undefined,
        newValues: {
          reviewDueAt: request.requestedDueAt,
          decisionNote: dto.decisionNote?.trim() || null,
        },
        title: `Review deadline extension approved - ${assignment.manuscript.manuscriptId}`,
        body: `The review deadline has been extended to ${request.requestedDueAt.toISOString().slice(0, 10)}.`,
        recipients: assignment.reviewer.user
          ? [
              {
                userId: assignment.reviewer.user.id,
                email: assignment.reviewer.user.email,
                recipientType: "Reviewer",
              },
            ]
          : [],
      });

      return {
        request: updatedRequest,
        recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);

    return result.request;
  }

  async rejectDeadlineExtension(
    id: string,
    requestId: string,
    dto: ReviewDeadlineExtensionDecisionDto,
    user: RequestUser,
  ) {
    this.assertHandlingEditor(user);

    const result = await this.prisma.$transaction(async (tx) => {
      const assignment = await tx.reviewerAssignment.findFirst({
        where: {
          id,
          active: true,
          handlingEditorId: user.sub,
        },
        include: {
          reviewer: {
            select: {
              user: {
                select: {
                  id: true,
                  email: true,
                },
              },
            },
          },
          manuscript: {
            select: {
              manuscriptId: true,
            },
          },
        },
      });

      if (!assignment) {
        throw new NotFoundException("Assignment not found");
      }

      const request =
        await tx.reviewDeadlineExtensionRequest.findFirst({
          where: {
            id: requestId,
            reviewerAssignmentId: assignment.id,
            status: "PENDING",
          },
        });

      if (!request) {
        throw new NotFoundException(
          "Pending deadline extension request not found",
        );
      }

      const updatedRequest =
        await tx.reviewDeadlineExtensionRequest.update({
          where: { id: request.id },
          data: {
            status: "REJECTED",
            decidedById: user.sub,
            decidedAt: new Date(),
            decisionNote: dto.decisionNote?.trim() || null,
          },
        });

      const recordedEmails = await this.events.record(tx, {
        actor: user,
        action: "workflow.review_deadline_extension_rejected",
        entityType: "ReviewDeadlineExtensionRequest",
        entityId: request.id,
        manuscriptId: assignment.manuscriptId,
        versionId: assignment.versionId,
        reviewRoundId: assignment.reviewRoundId ?? undefined,
        newValues: {
          requestedDueAt: request.requestedDueAt,
          decisionNote: dto.decisionNote?.trim() || null,
        },
        title: `Review deadline extension rejected - ${assignment.manuscript.manuscriptId}`,
        body: "The review deadline extension request was not approved.",
        recipients: assignment.reviewer.user
          ? [
              {
                userId: assignment.reviewer.user.id,
                email: assignment.reviewer.user.email,
                recipientType: "Reviewer",
              },
            ]
          : [],
      });

      return {
        request: updatedRequest,
        recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);

    return result.request;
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
            abstract: true,
            status: true,
            articleType: {
              select: {
                name: true,
              },
            },
            keywords: {
              select: {
                keyword: {
                  select: {
                    value: true,
                  },
                },
              },
            },
            jelCodes: {
              select: {
                jelCode: {
                  select: {
                    code: true,
                    label: true,
                  },
                },
              },
            },
            journal: {
              select: {
                reviewModel: true,
              },
            },
          },
        },
        version: {
          select: {
            id: true,
            versionId: true,
            versionNumber: true,
            titleSnapshot: true,
            abstractSnapshot: true,
          },
        },
        reviewRound: {
          select: {
            id: true,
            roundNumber: true,
            status: true,
          },
        },
        deadlineExtensionRequests: {
          orderBy: {
            createdAt: "desc",
          },
          select: {
            id: true,
            currentDueAt: true,
            requestedDueAt: true,
            reason: true,
            status: true,
            decisionNote: true,
            createdAt: true,
            decidedAt: true,
          },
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

  private async activateDraftAssignment(
    tx: Prisma.TransactionClient,
    assignment: {
      id: string;
    },
    context: {
      manuscript: {
        journal: {
          defaultInvitationResponseDays: number;
          defaultReviewDays: number;
        };
      };
    },
    dto: {
      invitationResponseDueAt?: string;
      reviewDueAt?: string;
      notes?: string;
    },
  ) {
    const now = new Date();

    const responseDueAt = dto.invitationResponseDueAt
      ? new Date(dto.invitationResponseDueAt)
      : addDays(
          now,
          context.manuscript.journal.defaultInvitationResponseDays,
        );

    const reviewDueAt = dto.reviewDueAt
      ? new Date(dto.reviewDueAt)
      : addDays(
          now,
          context.manuscript.journal.defaultReviewDays,
        );

    if (responseDueAt <= now || reviewDueAt <= responseDueAt) {
      throw new BadRequestException(
        "Invitation and review deadlines must be chronological and in the future",
      );
    }

    return tx.reviewerAssignment.update({
      where: {
        id: assignment.id,
      },
      data: {
        active: true,
        status: "INVITATION_SENT",
        invitationSentAt: now,
        invitationResponseDueAt: responseDueAt,
        reviewDueAt,
        notes: dto.notes?.trim(),
        invitationTokenHash: createHash("sha256")
          .update(randomBytes(32))
          .digest("hex"),
      },
    });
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

function endOfUtcDay(value: Date) {
  return new Date(
    Date.UTC(
      value.getUTCFullYear(),
      value.getUTCMonth(),
      value.getUTCDate(),
      23,
      59,
      59,
      999,
    ),
  );
}
function addDays(value: Date, days: number) {
  return new Date(value.getTime() + days * 86_400_000);
}









function formatReviewerWithdrawalReason(value: string) {
  switch (value) {
    case "CONFLICT_OF_INTEREST":
      return "Conflict of interest identified";
    case "TIME_CONSTRAINTS":
      return "Time constraints or workload";
    case "OUTSIDE_EXPERTISE":
      return "Manuscript is outside the Reviewer's expertise";
    case "PERSONAL_CIRCUMSTANCES":
      return "Personal circumstances";
    case "UNABLE_TO_MEET_DEADLINE":
      return "Unable to meet the review deadline";
    case "OTHER":
      return "Other";
    default:
      return value;
  }
}
function formatReviewerDeclineReason(value?: string | null) {
  if (!value) return "Not specified";

  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}
