import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@jms/database";
import { ROLE_KEYS, formatReviewerAssignmentId } from "@jms/shared";
import type { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { ManuscriptTransitionService } from "../workflow/manuscript-transition.service";
import { WorkflowEventsService } from "../workflow/workflow-events.service";
import type { ConfirmRoundHandlingEditorDto, StartReviewRoundDto } from "./dto";

@Injectable()
export class ReviewRoundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: ManuscriptTransitionService,
    private readonly events: WorkflowEventsService,
  ) {}

  async list(manuscriptId: string, user: RequestUser) {
    await this.assertAccess(manuscriptId, user);
    return this.prisma.reviewRound.findMany({
      where: { manuscriptId },
      include: {
        assignments: {
          select: {
            id: true,
            assignmentId: true,
            reviewerId: true,
            reviewerName: true,
            sourceReviewerAssignmentId: true,
            active: true,
            status: true,
            invitationResponse: true,
            invitationSentAt: true,
            invitationResponseAt: true,
            reviewDueAt: true,
            reviewSubmittedAt: true,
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
        },
        _count: { select: { reports: true } },
      },
      orderBy: { roundNumber: "desc" },
    });
  }

  async start(
    manuscriptId: string,
    dto: StartReviewRoundDto,
    user: RequestUser,
  ) {
    if (user.activeRoleKey !== ROLE_KEYS.handlingEditor) {
      throw new ForbiddenException(
        "The active Handling Editor workspace is required",
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.findFirst({
        where: {
          id: manuscriptId,
          status: {
            in: [
              "UNDER_INITIAL_EDITORIAL_REVIEW",
              "REVISION_SUBMITTED",
            ],
          },
          currentVersionId: { not: null },
          deletedAt: null,
          editorAssignments: {
            some: {
              editorId: user.sub,
              assignmentRole: "HANDLING_EDITOR",
              active: true,
            },
          },
          journalId: user.journalIds.length
            ? { in: user.journalIds }
            : undefined,
        },
        select: {
          id: true,
          manuscriptId: true,
          status: true,
          currentVersionId: true,
          handlingEditorId: true,
        },
      });

      if (!manuscript?.currentVersionId) {
        throw new NotFoundException("Manuscript assignment not found");
      }

      const existing = await tx.reviewRound.findFirst({
        where: {
          manuscriptId,
          versionId: manuscript.currentVersionId,
          status: { not: "CANCELLED" },
        },
      });

      if (existing) {
        throw new ConflictException(
          "An active review round already exists for this version",
        );
      }

      const latest = await tx.reviewRound.findFirst({
        where: { manuscriptId },
        orderBy: { roundNumber: "desc" },
        select: {
          id: true,
          roundNumber: true,
        },
      });

      const isRevision = manuscript.status === "REVISION_SUBMITTED";

      if (isRevision && !latest) {
        throw new ConflictException(
          "A previous review round is required before preparing a revision review round",
        );
      }

      const round = await tx.reviewRound.create({
        data: {
          manuscriptId,
          versionId: manuscript.currentVersionId,
          roundNumber: (latest?.roundNumber ?? 0) + 1,
          requiredReviewCount: dto.requiredReviewCount ?? 2,
          createdById: user.sub,
          status: isRevision ? "PREPARATION" : "REVIEWER_SELECTION",
          sourceReviewRoundId: isRevision ? latest!.id : undefined,
          proposedHandlingEditorId: isRevision
            ? manuscript.handlingEditorId ?? user.sub
            : undefined,
        },
      });

      if (isRevision) {
        const recordedEmails = await this.events.record(tx, {
          actor: user,
          action: "workflow.review_round_prepared",
          entityType: "ReviewRound",
          entityId: round.id,
          manuscriptId,
          versionId: manuscript.currentVersionId,
          reviewRoundId: round.id,
          newValues: {
            roundNumber: round.roundNumber,
            status: "PREPARATION",
            sourceReviewRoundId: latest!.id,
            proposedHandlingEditorId:
              manuscript.handlingEditorId ?? user.sub,
          },
          title: `Review round ${round.roundNumber} prepared - ${manuscript.manuscriptId}`,
          body:
            "The revised manuscript review round was prepared and is awaiting Handling Editor confirmation.",
          recipients: [],
        });

        return {
          round,
          recordedEmails,
        };
      }

      const transitioned = await this.transitions.apply(tx, {
        manuscriptId,
        action: "BEGIN_REVIEWER_SELECTION",
        actor: user,
        reason: `Review round ${round.roundNumber} started with ${round.requiredReviewCount} required reviews.`,
        metadata: {
          reviewRoundId: round.id,
        },
      });

      return {
        round,
        recordedEmails: transitioned.recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);

    return result.round;
  }
  async continueRevisionAutomatically(
    tx: Prisma.TransactionClient,
    manuscriptId: string,
    triggeredBy: RequestUser,
  ) {
    const manuscript = await tx.manuscript.findFirst({
      where: {
        id: manuscriptId,
        deletedAt: null,
        status: "REVISION_SUBMITTED",
        currentVersionId: {
          not: null,
        },
      },
      select: {
        id: true,
        manuscriptId: true,
        title: true,
        currentVersionId: true,
        handlingEditorId: true,
        journalId: true,
        journal: {
          select: {
            defaultReviewDays: true,
          },
        },
        currentVersion: {
          select: {
            versionId: true,
          },
        },
      },
    });

    if (
      !manuscript ||
      !manuscript.currentVersionId ||
      !manuscript.currentVersion
    ) {
      throw new NotFoundException(
        "Submitted revision not found for automatic review continuity",
      );
    }

    const existingRound = await tx.reviewRound.findFirst({
      where: {
        manuscriptId: manuscript.id,
        versionId: manuscript.currentVersionId,
        status: {
          not: "CANCELLED",
        },
      },
      select: {
        id: true,
      },
    });

    if (existingRound) {
      throw new ConflictException(
        "A review round already exists for the submitted revision",
      );
    }

    const sourceRound = await tx.reviewRound.findFirst({
      where: {
        manuscriptId: manuscript.id,
        status: "REVIEWS_COMPLETED",
      },
      orderBy: {
        roundNumber: "desc",
      },
      select: {
        id: true,
        roundNumber: true,
        requiredReviewCount: true,
        confirmedHandlingEditorId: true,
        proposedHandlingEditorId: true,
      },
    });

    if (!sourceRound) {
      throw new ConflictException(
        "A completed source review round is required for automatic revision continuity",
      );
    }

    const handlingEditorId =
      manuscript.handlingEditorId ??
      sourceRound.confirmedHandlingEditorId ??
      sourceRound.proposedHandlingEditorId;

    if (!handlingEditorId) {
      throw new ConflictException(
        "An existing Handling Editor is required for automatic revision continuity",
      );
    }

    const now = new Date();

    const round = await tx.reviewRound.create({
      data: {
        manuscriptId: manuscript.id,
        versionId: manuscript.currentVersionId,
        roundNumber: sourceRound.roundNumber + 1,
        requiredReviewCount: sourceRound.requiredReviewCount,
        createdById: triggeredBy.sub,
        sourceReviewRoundId: sourceRound.id,
        status: "REVIEWER_SELECTION",
        proposedHandlingEditorId: handlingEditorId,
        confirmedHandlingEditorId: handlingEditorId,
        handlingEditorConfirmedById: null,
        handlingEditorConfirmedAt: now,
      },
      include: {
        version: {
          select: {
            versionId: true,
          },
        },
      },
    });

    const previousAssignments =
      await tx.reviewerAssignment.findMany({
        where: {
          reviewRoundId: sourceRound.id,
          status: "COMPLETED",
          reviewSubmittedAt: {
            not: null,
          },
          invitationResponse: "ACCEPTED",
          confidentialityAgreementAccepted: true,
        },
        select: {
          id: true,
          reviewerId: true,
          reviewerName: true,
          invitationResponseAt: true,
          conflictOfInterestDeclaration: true,
          reviewer: {
            select: {
              id: true,
              userId: true,
              email: true,
              maximumActiveReviews: true,
            },
          },
        },
        orderBy: {
          createdAt: "asc",
        },
      });

    const reviewDueAt = new Date(now);
    reviewDueAt.setUTCDate(
      reviewDueAt.getUTCDate() +
        manuscript.journal.defaultReviewDays,
    );

    const recordedEmails = [];
    let continuedReviewerCount = 0;

    for (const previous of previousAssignments) {
      const workload = await tx.reviewer.updateMany({
        where: {
          id: previous.reviewerId,
          currentActiveReviews: {
            lt: previous.reviewer.maximumActiveReviews,
          },
        },
        data: {
          currentActiveReviews: {
            increment: 1,
          },
        },
      });

      if (workload.count !== 1) {
        continue;
      }

      continuedReviewerCount += 1;

      const assignment = await tx.reviewerAssignment.create({
        data: {
          assignmentId: formatReviewerAssignmentId(
            round.version.versionId,
            continuedReviewerCount,
          ),
          manuscriptId: manuscript.id,
          versionId: manuscript.currentVersionId,
          reviewRoundId: round.id,
          reviewerId: previous.reviewerId,
          reviewerName: previous.reviewerName,
          handlingEditorId,
          status: "REVIEW_IN_PROGRESS",
          active: true,
          invitationResponse: "ACCEPTED",
          invitationResponseAt:
            previous.invitationResponseAt ?? now,
          invitationSentAt: null,
          invitationResponseDueAt: null,
          invitationTokenHash: null,
          conflictOfInterestDeclaration:
            previous.conflictOfInterestDeclaration,
          confidentialityAgreementAccepted: true,
          reviewDueAt,
          sourceReviewerAssignmentId: previous.id,
          notes:
            "Continued Reviewer assignment for revised manuscript.",
        },
      });

      recordedEmails.push(
        ...(await this.events.record(tx, {
          actor: null,
          action: "workflow.reviewer_re_review_assigned",
          entityType: "ReviewerAssignment",
          entityId: assignment.id,
          manuscriptId: manuscript.id,
          versionId: manuscript.currentVersionId,
          reviewRoundId: round.id,
          journalId: manuscript.journalId,
          newValues: {
            assignmentId: assignment.assignmentId,
            reviewerId: previous.reviewerId,
            sourceReviewerAssignmentId: previous.id,
            roundNumber: round.roundNumber,
            reviewDueAt: reviewDueAt.toISOString(),
          },
          metadata: {
            automaticContinuity: true,
            triggeredByUserId: triggeredBy.sub,
          },
          title: `Revised Manuscript Ready for Re-review - ${manuscript.manuscriptId}`,
          body: [
            "Dear Reviewer,",
            "",
            `A revised version of "${manuscript.title}" has been submitted and is ready for your re-review.`,
            "",
            `Manuscript ID: ${manuscript.manuscriptId}`,
            `Version: ${manuscript.currentVersion.versionId}`,
            `Review Round: ${round.roundNumber}`,
            `Review deadline: ${reviewDueAt.toISOString().slice(0, 10)}`,
            "",
            "As a reviewer of the previous version, you have been assigned to evaluate the revised manuscript in this review round.",
            "",
            "Please access your Reviewer workspace to review the revised version, consider the authors' responses to the previous comments, and submit your updated review report by the deadline indicated above.",
            "",
            "Kind regards,",
            "Editorial Office",
            "Journal of Economy and its Applications",
          ].join("\n"),
          recipients: [
            {
              userId: previous.reviewer.userId ?? undefined,
              email: previous.reviewer.email,
              recipientType: "REVIEWER",
            },
          ],
        })),
      );
    }

    const transitioned =
      await this.transitions.applySystemRevisionContinuity(tx, {
        manuscriptId: manuscript.id,
        reviewRoundId: round.id,
        reason: `Review round ${round.roundNumber} was created automatically after revision submission with ${continuedReviewerCount} continuing Reviewers.`,
        metadata: {
          automaticContinuity: true,
          triggeredByUserId: triggeredBy.sub,
          sourceReviewRoundId: sourceRound.id,
          handlingEditorId,
          continuedReviewerCount,
          requiredReviewCount: round.requiredReviewCount,
        },
      });

    recordedEmails.push(...transitioned.recordedEmails);

    if (continuedReviewerCount < round.requiredReviewCount) {
      const handlingEditor = await tx.user.findUnique({
        where: {
          id: handlingEditorId,
        },
        select: {
          id: true,
          email: true,
        },
      });

      if (handlingEditor) {
        recordedEmails.push(
          ...(await this.events.record(tx, {
            actor: null,
            action: "workflow.reviewer_selection_required",
            entityType: "ReviewRound",
            entityId: round.id,
            manuscriptId: manuscript.id,
            versionId: manuscript.currentVersionId,
            reviewRoundId: round.id,
            journalId: manuscript.journalId,
            newValues: {
              continuedReviewerCount,
              requiredReviewCount: round.requiredReviewCount,
            },
            metadata: {
              automaticContinuity: true,
              triggeredByUserId: triggeredBy.sub,
            },
            title: `Reviewer selection required - ${manuscript.manuscriptId}`,
            body: `${continuedReviewerCount} previous Reviewers continued automatically, but ${round.requiredReviewCount} reviews are required. Please select the remaining Reviewer(s).`,
            recipients: [
              {
                userId: handlingEditor.id,
                email: handlingEditor.email,
                recipientType: "EDITOR",
              },
            ],
          })),
        );
      }
    }

    return {
      round,
      recordedEmails,
      continuedReviewerCount,
    };
  }

  async confirmHandlingEditor(
    roundId: string,
    dto: ConfirmRoundHandlingEditorDto,
    user: RequestUser,
  ) {
    if (
      ![
        ROLE_KEYS.managingEditor,
        ROLE_KEYS.editorInChief,
      ].includes(user.activeRoleKey as never)
    ) {
      throw new ForbiddenException(
        "Only the Managing Editor or Editor-in-Chief can confirm the Handling Editor for a revised review round",
      );
    }

    const reason = dto.reason?.trim();

    const result = await this.prisma.$transaction(async (tx) => {
      const round = await tx.reviewRound.findFirst({
        where: {
          id: roundId,
          status: "PREPARATION",
          manuscript: {
            deletedAt: null,
            status: "REVISION_SUBMITTED",
            journalId: user.journalIds.length
              ? { in: user.journalIds }
              : undefined,
          },
        },
        include: {
          manuscript: {
            include: {
              journal: {
                select: {
                  defaultReviewDays: true,
                },
              },
            },
          },
          version: {
            select: {
              versionId: true,
            },
          },
        },
      });

      if (!round) {
        throw new NotFoundException(
          "Review round preparation not found",
        );
      }

      if (round.handlingEditorConfirmedAt) {
        throw new ConflictException(
          "The Handling Editor has already been confirmed for this review round",
        );
      }

      const editor = await tx.user.findFirst({
        where: {
          id: dto.handlingEditorId,
          active: true,
          deletedAt: null,
          roles: {
            some: {
              active: true,
              role: {
                key: ROLE_KEYS.handlingEditor,
                active: true,
              },
              OR: [
                { journalId: round.manuscript.journalId },
                { journalId: null },
              ],
            },
          },
        },
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      });

      if (!editor) {
        throw new NotFoundException(
          "The selected Handling Editor is not available for this journal",
        );
      }

      const currentAssignment =
        await tx.editorAssignment.findFirst({
          where: {
            manuscriptId: round.manuscriptId,
            assignmentRole: "HANDLING_EDITOR",
            active: true,
          },
          orderBy: {
            assignedAt: "desc",
          },
        });

      if (
        currentAssignment &&
        currentAssignment.editorId !== editor.id
      ) {
        if (!reason) {
          throw new ConflictException(
            "A reason is required when replacing the proposed Handling Editor",
          );
        }

        await tx.editorAssignment.update({
          where: {
            id: currentAssignment.id,
          },
          data: {
            active: false,
            endedAt: new Date(),
            notes: reason,
          },
        });

        await tx.editorAssignment.create({
          data: {
            manuscriptId: round.manuscriptId,
            editorId: editor.id,
            assignmentRole: "HANDLING_EDITOR",
            assignedById: user.sub,
            notes: reason,
          },
        });

        await tx.manuscript.update({
          where: {
            id: round.manuscriptId,
          },
          data: {
            handlingEditorId: editor.id,
            updatedById: user.sub,
          },
        });
      } else if (!currentAssignment) {
        await tx.editorAssignment.create({
          data: {
            manuscriptId: round.manuscriptId,
            editorId: editor.id,
            assignmentRole: "HANDLING_EDITOR",
            assignedById: user.sub,
            notes: reason,
          },
        });

        await tx.manuscript.update({
          where: {
            id: round.manuscriptId,
          },
          data: {
            handlingEditorId: editor.id,
            updatedById: user.sub,
          },
        });
      }

      const confirmedAt = new Date();

      const updatedRound = await tx.reviewRound.update({
        where: {
          id: round.id,
        },
        data: {
          confirmedHandlingEditorId: editor.id,
          handlingEditorConfirmedById: user.sub,
          handlingEditorConfirmedAt: confirmedAt,
        },
      });

      if (!round.sourceReviewRoundId) {
        throw new ConflictException(
          "A source review round is required before reviewer preselection",
        );
      }

      const previousAssignments =
        await tx.reviewerAssignment.findMany({
          where: {
            reviewRoundId: round.sourceReviewRoundId,
            status: "COMPLETED",
            reviewSubmittedAt: {
              not: null,
            },
            invitationResponse: "ACCEPTED",
            confidentialityAgreementAccepted: true,
          },
          select: {
            id: true,
            reviewerId: true,
            reviewerName: true,
            invitationResponseAt: true,
            conflictOfInterestDeclaration: true,
            reviewer: {
              select: {
                id: true,
                userId: true,
                email: true,
                maximumActiveReviews: true,
              },
            },
          },
          orderBy: {
            createdAt: "asc",
          },
        });

      const existingAssignmentCount =
        await tx.reviewerAssignment.count({
          where: {
            versionId: round.versionId,
          },
        });

      const reviewDueAt = addDays(
        confirmedAt,
        round.manuscript.journal.defaultReviewDays,
      );

      const recordedEmails = [];

      for (const [index, previous] of previousAssignments.entries()) {
        const workload = await tx.reviewer.updateMany({
          where: {
            id: previous.reviewerId,
            currentActiveReviews: {
              lt: previous.reviewer.maximumActiveReviews,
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
            `Reviewer ${previous.reviewerName} has reached the active review workload limit`,
          );
        }

        const assignment = await tx.reviewerAssignment.create({
          data: {
            assignmentId: formatReviewerAssignmentId(
              round.version.versionId,
              existingAssignmentCount + index + 1,
            ),
            manuscriptId: round.manuscriptId,
            versionId: round.versionId,
            reviewRoundId: round.id,
            reviewerId: previous.reviewerId,
            reviewerName: previous.reviewerName,
            handlingEditorId: editor.id,
            status: "REVIEW_IN_PROGRESS",
            active: true,
            invitationResponse: "ACCEPTED",
            invitationResponseAt:
              previous.invitationResponseAt ?? confirmedAt,
            invitationSentAt: null,
            invitationResponseDueAt: null,
            invitationTokenHash: null,
            conflictOfInterestDeclaration:
              previous.conflictOfInterestDeclaration,
            confidentialityAgreementAccepted: true,
            reviewDueAt,
            sourceReviewerAssignmentId: previous.id,
            notes:
              "Continued Reviewer assignment for revised manuscript.",
          },
        });

        recordedEmails.push(
          ...(await this.events.record(tx, {
            actor: user,
            action: "workflow.reviewer_re_review_assigned",
            entityType: "ReviewerAssignment",
            entityId: assignment.id,
            manuscriptId: round.manuscriptId,
            versionId: round.versionId,
            reviewRoundId: round.id,
            newValues: {
              assignmentId: assignment.assignmentId,
              reviewerId: previous.reviewerId,
              roundNumber: round.roundNumber,
              sourceReviewerAssignmentId: previous.id,
              reviewDueAt: reviewDueAt.toISOString(),
            },
            title: `Revised Manuscript Ready for Re-review - ${round.manuscript.manuscriptId}`,
            body: [
              "Dear Reviewer,",
              "",
              `A revised version of "${round.manuscript.title}" has been submitted and is ready for your re-review.`,
              "",
              `Manuscript ID: ${round.manuscript.manuscriptId}`,
              `Review Round: ${round.roundNumber}`,
              `Review deadline: ${reviewDueAt.toISOString().slice(0, 10)}`,
              "",
              "As a reviewer of the previous version, you have been assigned to evaluate the revised manuscript in this review round.",
              "",
              "Please access your Reviewer workspace to review the revised version, consider the authors' responses to the previous comments, and submit your updated review report by the deadline indicated above.",
              "",
              "Kind regards,",
              "Editorial Office",
              "Journal of Economy and its Applications",
            ].join("\n"),
            recipients: [
              {
                userId: previous.reviewer.userId ?? undefined,
                email: previous.reviewer.email,
                recipientType: "REVIEWER",
              },
            ],
          })),
        );
      }

      const transitioned = await this.transitions.apply(tx, {
        manuscriptId: round.manuscriptId,
        action: "CONFIRM_ROUND_HANDLING_EDITOR",
        actor: user,
        reason:
          currentAssignment?.editorId === editor.id
            ? `Handling Editor ${editor.fullName} confirmed for review round ${round.roundNumber}.`
            : `Handling Editor ${editor.fullName} assigned and confirmed for review round ${round.roundNumber}.`,
        metadata: {
          reviewRoundId: round.id,
          proposedHandlingEditorId:
            round.proposedHandlingEditorId,
          confirmedHandlingEditorId: editor.id,
          reviewerContinuityCount: previousAssignments.length,
        },
      });

      recordedEmails.push(...transitioned.recordedEmails);

      if (previousAssignments.length >= round.requiredReviewCount) {
        const reviewStarted = await this.transitions.apply(tx, {
          manuscriptId: round.manuscriptId,
          action: "START_REVIEW",
          actor: user,
          systemContext: "REVIEWER_CONTINUITY",
          reason: `${previousAssignments.length} previous Reviewers continued automatically for review round ${round.roundNumber}.`,
          metadata: {
            reviewRoundId: round.id,
            reviewerContinuity: true,
          },
        });

        recordedEmails.push(...reviewStarted.recordedEmails);
      }

function addDays(value: Date, days: number) {
  const result = new Date(value);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

      return {
        round: updatedRound,
        recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);

    return result.round;
  }
  private async assertAccess(manuscriptId: string, user: RequestUser) {
    const manuscript = await this.prisma.manuscript.findFirst({
      where: {
        id: manuscriptId,
        deletedAt: null,
        journalId: user.journalIds.length ? { in: user.journalIds } : undefined,
        ...(user.activeRoleKey === ROLE_KEYS.handlingEditor
          ? {
              editorAssignments: {
                some: { editorId: user.sub, active: true },
              },
            }
          : {}),
      },
      select: { id: true },
    });
    if (!manuscript) throw new NotFoundException("Manuscript not found");
  }
}










