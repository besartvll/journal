import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@jms/database";
import { WORKFLOW_TRANSITIONS, type WorkflowAction } from "@jms/shared";
import type { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import {
  type RecordedEmail,
  type WorkflowRecipient,
  WorkflowEventsService,
} from "./workflow-events.service";

export type TransitionInput = {
  manuscriptId: string;
  action: WorkflowAction;
  actor: RequestUser;
  reason: string;
  recipients?: WorkflowRecipient[];
  title?: string;
  metadata?: unknown;
};

export type AppliedTransition = {
  manuscript: { id: string; status: string; currentVersionId: string | null };
  recordedEmails: RecordedEmail[];
};

@Injectable()
export class ManuscriptTransitionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: WorkflowEventsService,
  ) {}

  async execute(input: TransitionInput) {
    const result = await this.prisma.$transaction((tx) =>
      this.apply(tx, input),
    );
    await this.events.dispatch(result.recordedEmails);
    return result.manuscript;
  }

  async apply(
    tx: Prisma.TransactionClient,
    input: TransitionInput,
  ): Promise<AppliedTransition> {
    const definition = WORKFLOW_TRANSITIONS[input.action];
    const manuscript = await tx.manuscript.findFirst({
      where: { id: input.manuscriptId, deletedAt: null },
      select: {
        id: true,
        manuscriptId: true,
        status: true,
        currentVersionId: true,
        journalId: true,
      },
    });
    if (!manuscript) throw new NotFoundException("Manuscript not found");
    if (
      !input.actor.activeRoleKey ||
      !definition.roles.includes(input.actor.activeRoleKey as never)
    ) {
      throw new ForbiddenException(
        `The active ${input.actor.activeRoleKey ?? "unknown"} role cannot perform ${input.action}`,
      );
    }
    if (!definition.from.includes(manuscript.status)) {
      throw new ConflictException(
        `Invalid ${input.action} transition from ${manuscript.status}`,
      );
    }
    if (
      input.actor.journalIds.length &&
      !input.actor.journalIds.includes(manuscript.journalId)
    ) {
      throw new NotFoundException("Manuscript not found");
    }

    const round = await this.assertPrerequisites(tx, manuscript, input);
    const updated = await tx.manuscript.update({
      where: { id: manuscript.id },
      data: {
        status: definition.to as never,
        updatedById: input.actor.sub,
      },
      select: { id: true, status: true, currentVersionId: true },
    });
    await tx.manuscriptStatusHistory.create({
      data: {
        manuscriptId: manuscript.id,
        versionId: manuscript.currentVersionId,
        previousStatus: manuscript.status,
        newStatus: definition.to as never,
        changedById: input.actor.sub,
        reason: input.reason,
      },
    });

    await this.updateRoundStatus(tx, input.action, round?.id);
    const recordedEmails = await this.events.record(tx, {
      actor: input.actor,
      action: `workflow.${input.action.toLowerCase()}`,
      entityType: "Manuscript",
      entityId: manuscript.id,
      manuscriptId: manuscript.id,
      versionId: manuscript.currentVersionId,
      reviewRoundId: round?.id,
      previousValues: { status: manuscript.status },
      newValues: { status: definition.to },
      metadata: input.metadata,
      title:
        input.title ?? workflowTitle(input.action, manuscript.manuscriptId),
      body: input.reason,
      recipients: input.recipients,
    });
    return { manuscript: updated, recordedEmails };
  }

  private async assertPrerequisites(
    tx: Prisma.TransactionClient,
    manuscript: {
      id: string;
      currentVersionId: string | null;
    },
    input: TransitionInput,
  ) {
    if (!manuscript.currentVersionId) {
      throw new BadRequestException("Current manuscript version is required");
    }

    if (input.action === "SUBMIT_MANUSCRIPT") {
      const submission = await tx.manuscript.findUniqueOrThrow({
        where: { id: manuscript.id },
        include: {
          currentVersion: {
            include: {
              versionFiles: {
                include: { manuscriptFile: true },
              },
            },
          },
          authors: true,
          files: {
            where: { active: true, versionId: manuscript.currentVersionId },
          },
        },
      });
      const missing: string[] = [];
      if (submission.title.trim().length < 10) missing.push("title");
      if (submission.abstract.trim().length < 100) missing.push("abstract");
      if (!submission.authors.length) missing.push("authors");
      if (!submission.ethicalDeclarations?.trim()) missing.push("ethics");
      if (!submission.conflictOfInterest?.trim()) missing.push("conflict");
      if (!submission.dataAvailability?.trim())
        missing.push("data availability");
      if (!submission.originalityConfirmed)
        missing.push("originality confirmation");
      if (!submission.notUnderReviewElsewhere)
        missing.push("not-under-review confirmation");
      const directUploaded = submission.files.filter(
        (file) =>
          file.active &&
          !file.deletedAt &&
          ["UPLOADED", "PENDING_REVIEW", "APPROVED"].includes(
            file.processingStatus,
          ),
      );
      const linkedUploaded =
        submission.currentVersion?.versionFiles
          .map((link) => link.manuscriptFile)
          .filter(
            (file) =>
              file.active &&
              !file.deletedAt &&
              ["UPLOADED", "PENDING_REVIEW", "APPROVED"].includes(
                file.processingStatus,
              ),
          ) ?? [];
      const uploaded = [
        ...new Map(
          [...linkedUploaded, ...directUploaded].map((file) => [file.id, file]),
        ).values(),
      ];
      if (!uploaded.some((file) => file.category === "ANONYMOUS_MANUSCRIPT"))
        missing.push("anonymized manuscript");
      if (!uploaded.some((file) => file.category === "TITLE_PAGE"))
        missing.push("title page");
      if (missing.length) {
        throw new BadRequestException(
          `Submission requirements are incomplete: ${missing.join(", ")}`,
        );
      }
    }

    if (
      [
        "RETURN_FOR_CORRECTION",
        "DESK_REJECT",
        "PROCEED_TO_HANDLING_EDITOR",
      ].includes(input.action)
    ) {
      const screening = await tx.editorialScreening.findFirst({
        where: {
          manuscriptId: manuscript.id,
          versionId: manuscript.currentVersionId,
        },
        orderBy: { completedAt: "desc" },
      });
      if (!screening)
        throw new BadRequestException(
          "A completed screening record is required",
        );
    }

    if (input.action === "ASSIGN_HANDLING_EDITOR") {
      const assignment = await tx.editorAssignment.findFirst({
        where: {
          manuscriptId: manuscript.id,
          assignmentRole: "HANDLING_EDITOR",
          active: true,
        },
      });
      if (!assignment)
        throw new BadRequestException("An active Handling Editor is required");
    }

    const round = await tx.reviewRound.findFirst({
      where: {
        manuscriptId: manuscript.id,
        versionId: manuscript.currentVersionId,
      },
      orderBy: { roundNumber: "desc" },
    });
    if (
      [
        "BEGIN_REVIEWER_SELECTION",
        "SEND_REVIEWER_INVITATIONS",
        "START_REVIEW",
        "COMPLETE_REVIEWS",
        "RECOMMEND_EDITORIAL_DECISION",
      ].includes(input.action) &&
      !round
    ) {
      throw new BadRequestException("An active review round is required");
    }
    if (input.action === "BEGIN_REVIEWER_SELECTION") {
      const assignment = await tx.editorAssignment.findFirst({
        where: {
          manuscriptId: manuscript.id,
          editorId: input.actor.sub,
          assignmentRole: "HANDLING_EDITOR",
          active: true,
        },
      });
      if (!assignment)
        throw new NotFoundException("Manuscript assignment not found");
    }
    if (input.action === "SEND_REVIEWER_INVITATIONS" && round) {
      const invited = await tx.reviewerAssignment.count({
        where: {
          reviewRoundId: round.id,
          active: true,
          status: { notIn: ["DECLINED", "CANCELLED"] },
        },
      });
      if (invited < round.requiredReviewCount) {
        throw new BadRequestException(
          `At least ${round.requiredReviewCount} Reviewer invitations are required`,
        );
      }
    }
    if (input.action === "START_REVIEW" && round) {
      const accepted = await tx.reviewerAssignment.count({
        where: {
          reviewRoundId: round.id,
          active: true,
          invitationResponse: "ACCEPTED",
          confidentialityAgreementAccepted: true,
        },
      });

      if (accepted < round.requiredReviewCount) {
        throw new BadRequestException(
          `${round.requiredReviewCount} accepted Reviewers are required`,
        );
      }
    }

    if (input.action === "RECOMMEND_EDITORIAL_DECISION" && round) {
      if (round.status !== "REVIEWS_COMPLETED") {
        throw new BadRequestException(
          "The review round must be completed before an editorial recommendation",
        );
      }

      const assignment = await tx.editorAssignment.findFirst({
        where: {
          manuscriptId: manuscript.id,
          editorId: input.actor.sub,
          assignmentRole: "HANDLING_EDITOR",
          active: true,
        },
      });

      if (!assignment) {
        throw new NotFoundException("Manuscript assignment not found");
      }

      if (
        !round.handlingEditorRecommendation ||
        !round.handlingEditorRationale ||
        !round.handlingEditorRecommendedById ||
        !round.handlingEditorRecommendedAt
      ) {
        throw new BadRequestException(
          "A Handling Editor recommendation is required",
        );
      }
    }

    if (
      [
        "ACCEPT_MANUSCRIPT",
        "REQUEST_MINOR_REVISION",
        "REQUEST_MAJOR_REVISION",
        "REJECT_MANUSCRIPT",
      ].includes(input.action)
    ) {
      if (!round) {
        throw new BadRequestException(
          "A completed review round is required for a final editorial decision",
        );
      }

      if (round.status !== "REVIEWS_COMPLETED") {
        throw new BadRequestException(
          "The review round must be completed before a final editorial decision",
        );
      }

      if (
        !round.handlingEditorRecommendation ||
        !round.handlingEditorRationale ||
        !round.handlingEditorRecommendedById ||
        !round.handlingEditorRecommendedAt
      ) {
        throw new BadRequestException(
          "A Handling Editor recommendation is required before a final editorial decision",
        );
      }
    }

    return round;
  }

  private async updateRoundStatus(
    tx: Prisma.TransactionClient,
    action: WorkflowAction,
    reviewRoundId?: string,
  ) {
    if (!reviewRoundId) return;

    if (action === "BEGIN_REVIEWER_SELECTION") {
      await tx.reviewRound.update({
        where: { id: reviewRoundId },
        data: { status: "REVIEWER_SELECTION" },
      });
    } else if (action === "SEND_REVIEWER_INVITATIONS") {
      await tx.reviewRound.update({
        where: { id: reviewRoundId },
        data: { status: "INVITING" },
      });
    } else if (action === "START_REVIEW") {
      await tx.reviewRound.update({
        where: { id: reviewRoundId },
        data: { status: "UNDER_REVIEW", startedAt: new Date() },
      });
    } else if (action === "COMPLETE_REVIEWS") {
      await tx.reviewRound.update({
        where: { id: reviewRoundId },
        data: { status: "REVIEWS_COMPLETED", completedAt: new Date() },
      });
    } else if (action === "REOPEN_REVIEW") {
      await tx.reviewRound.update({
        where: { id: reviewRoundId },
        data: { status: "UNDER_REVIEW", completedAt: null },
      });
    }
  }
}

function workflowTitle(action: WorkflowAction, reference: string | null) {
  const label = action.toLowerCase().replaceAll("_", " ");
  return `${label.charAt(0).toUpperCase()}${label.slice(1)} - ${reference ?? "manuscript"}`;
}