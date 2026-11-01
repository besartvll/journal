import { buildEditorialRecommendationEmail } from "../communications/editorial-recommendation-email";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ROLE_KEYS } from "@jms/shared";
import type { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { ManuscriptTransitionService } from "../workflow/manuscript-transition.service";
import { WorkflowEventsService } from "../workflow/workflow-events.service";

export type EditorialRecommendationInput = {
  manuscriptId: string;
  recommendation:
    | "ACCEPT"
    | "MINOR_REVISION"
    | "MAJOR_REVISION"
    | "REJECT"
    | "RESUBMIT_FOR_REVIEW";
  rationale: string;
};

@Injectable()
export class EditorialRecommendationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: ManuscriptTransitionService,
    private readonly events: WorkflowEventsService,
  ) {}

  async recommend(input: EditorialRecommendationInput, user: RequestUser) {
    if (user.activeRoleKey !== ROLE_KEYS.handlingEditor) {
      throw new ForbiddenException(
        "The active Handling Editor workspace is required",
      );
    }

    const rationale = input.rationale.trim();

    if (!rationale) {
      throw new BadRequestException("Recommendation rationale is required");
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.findFirst({
        where: {
          id: input.manuscriptId,
          deletedAt: null,
          status: "REVIEWS_COMPLETED",
          editorAssignments: {
            some: {
              editorId: user.sub,
              assignmentRole: "HANDLING_EDITOR",
              active: true,
            },
          },
        },
        select: {
          id: true,
          manuscriptId: true,
          currentVersionId: true,
          journalId: true,
          title: true,
          journal: {
            select: { name: true, shortName: true },
          },
        },
      });

      if (!manuscript) {
        throw new NotFoundException("Manuscript assignment not found");
      }

      if (!manuscript.currentVersionId) {
        throw new BadRequestException("Current manuscript version is required");
      }

      const round = await tx.reviewRound.findFirst({
        where: {
          manuscriptId: manuscript.id,
          versionId: manuscript.currentVersionId,
        },
        orderBy: { roundNumber: "desc" },
      });

      if (!round) {
        throw new NotFoundException("Review round not found");
      }

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`review-round:${round.id}`}))`;

      if (round.status !== "REVIEWS_COMPLETED") {
        throw new ConflictException(
          "The review round is not ready for editorial recommendation",
        );
      }

      if (round.handlingEditorRecommendedAt) {
        throw new ConflictException(
          "An editorial recommendation has already been submitted",
        );
      }

      const recommendedAt = new Date();

      const updatedRound = await tx.reviewRound.update({
        where: { id: round.id },
        data: {
          handlingEditorRecommendation: input.recommendation,
          handlingEditorRationale: rationale,
          handlingEditorRecommendedById: user.sub,
          handlingEditorRecommendedAt: recommendedAt,
        },
      });

      const managingEditorRoles = await tx.userRole.findMany({
        where: {
          active: true,
          OR: [{ journalId: manuscript.journalId }, { journalId: null }],
          role: {
            active: true,
            key: ROLE_KEYS.managingEditor,
          },
          user: {
            active: true,
            deletedAt: null,
          },
        },
        select: {
          userId: true,
          user: {
            select: {
              email: true,
            },
          },
        },
      });

      const managingEditorRecipients = managingEditorRoles.map((entry) => ({
        userId: entry.userId,
        email: entry.user.email,
        recipientType: "Managing Editor",
      }));

      const transitioned = await this.transitions.apply(tx, {
        manuscriptId: manuscript.id,
        action: "RECOMMEND_EDITORIAL_DECISION",
        actor: user,
        ...buildEditorialRecommendationEmail({
          journal: manuscript.journal,
          manuscriptReference: manuscript.manuscriptId ?? manuscript.id,
          manuscriptTitle: manuscript.title,
          roundNumber: round.roundNumber,
          recommendation: input.recommendation,
          rationale,
        }),
        recipients: managingEditorRecipients,
        reason: [
          `Manuscript ${manuscript.manuscriptId} - ${manuscript.title}`,
          "",
          "The Handling Editor has submitted an editorial recommendation.",
          "",
          `Recommendation: ${input.recommendation.replace(/_/g, " ")}`,
          "",
          "Rationale:",
          rationale,
          "",
          "The manuscript is now awaiting the final editorial decision.",
        ].join("\n"),
        metadata: {
          reviewRoundId: round.id,
          recommendation: input.recommendation,
        },
      });

      return {
        round: updatedRound,
        recordedEmails: transitioned.recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);

    return result.round;
  }
  async startInitialReview(manuscriptId: string, user: RequestUser) {
    if (user.activeRoleKey !== ROLE_KEYS.handlingEditor) {
      throw new ForbiddenException(
        "The active Handling Editor workspace is required",
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.findFirst({
        where: {
          id: manuscriptId,
          deletedAt: null,
          status: "EDITOR_ASSIGNED",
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
        },
      });

      if (!manuscript) {
        throw new NotFoundException("Manuscript assignment not found");
      }

      const assignment = await tx.editorAssignment.findFirst({
        where: {
          manuscriptId,
          editorId: user.sub,
          assignmentRole: "HANDLING_EDITOR",
          active: true,
        },
        orderBy: { assignedAt: "desc" },
      });

      if (!assignment) {
        throw new NotFoundException("Manuscript assignment not found");
      }

      if (assignment.initialReviewStartedAt) {
        throw new ConflictException(
          "Initial editorial review has already been started",
        );
      }

      const startedAt = new Date();

      const updatedAssignment = await tx.editorAssignment.update({
        where: { id: assignment.id },
        data: {
          initialReviewStartedAt: startedAt,
        },
      });

      const transitioned = await this.transitions.apply(tx, {
        manuscriptId,
        action: "START_INITIAL_EDITORIAL_REVIEW",
        actor: user,
        reason: "Handling Editor started the initial editorial review.",
        metadata: {
          editorAssignmentId: assignment.id,
          initialReviewStartedAt: startedAt.toISOString(),
        },
      });

      return {
        assignment: updatedAssignment,
        recordedEmails: transitioned.recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);
    return result.assignment;
  }

  async recommendPreReviewReject(
    manuscriptId: string,
    rationaleInput: string,
    user: RequestUser,
  ) {
    if (user.activeRoleKey !== ROLE_KEYS.handlingEditor) {
      throw new ForbiddenException(
        "The active Handling Editor workspace is required",
      );
    }

    const rationale = rationaleInput.trim();

    if (!rationale) {
      throw new BadRequestException(
        "Pre-review rejection rationale is required",
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.findFirst({
        where: {
          id: manuscriptId,
          deletedAt: null,
          status: "UNDER_INITIAL_EDITORIAL_REVIEW",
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
        },
      });

      if (!manuscript) {
        throw new NotFoundException("Manuscript assignment not found");
      }

      const assignment = await tx.editorAssignment.findFirst({
        where: {
          manuscriptId,
          editorId: user.sub,
          assignmentRole: "HANDLING_EDITOR",
          active: true,
        },
        orderBy: { assignedAt: "desc" },
      });

      if (!assignment) {
        throw new NotFoundException("Manuscript assignment not found");
      }

      if (assignment.initialEditorialRecommendedAt) {
        throw new ConflictException(
          "An initial editorial recommendation has already been submitted",
        );
      }

      const recommendedAt = new Date();

      const updatedAssignment = await tx.editorAssignment.update({
        where: { id: assignment.id },
        data: {
          initialEditorialRecommendation: "REJECT",
          initialEditorialRationale: rationale,
          initialEditorialRecommendedAt: recommendedAt,
        },
      });

      const transitioned = await this.transitions.apply(tx, {
        manuscriptId,
        action: "RECOMMEND_PRE_REVIEW_REJECT",
        actor: user,
        reason: "Handling Editor recommended rejection before peer review.",
        metadata: {
          editorAssignmentId: assignment.id,
          recommendation: "REJECT",
          rationale,
        },
      });

      return {
        assignment: updatedAssignment,
        recordedEmails: transitioned.recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);
    return result.assignment;
  }

  async overridePreReviewReject(
    manuscriptId: string,
    rationaleInput: string,
    user: RequestUser,
  ) {
    const rationale = rationaleInput.trim();

    if (!rationale) {
      throw new BadRequestException("Override rationale is required");
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.findFirst({
        where: {
          id: manuscriptId,
          deletedAt: null,
          status: "AWAITING_EDITORIAL_DECISION",
          journalId: user.journalIds.length
            ? { in: user.journalIds }
            : undefined,
        },
        select: {
          id: true,
          manuscriptId: true,
        },
      });

      if (!manuscript) {
        throw new NotFoundException("Manuscript not found");
      }

      const assignment = await tx.editorAssignment.findFirst({
        where: {
          manuscriptId,
          assignmentRole: "HANDLING_EDITOR",
          active: true,
          initialEditorialRecommendation: "REJECT",
          initialEditorialRecommendedAt: { not: null },
          initialEditorialResolvedAt: null,
        },
        orderBy: { assignedAt: "desc" },
      });

      if (!assignment) {
        throw new BadRequestException(
          "There is no unresolved pre-review rejection recommendation",
        );
      }

      const resolvedAt = new Date();

      const updatedAssignment = await tx.editorAssignment.update({
        where: { id: assignment.id },
        data: {
          initialEditorialResolvedAt: resolvedAt,
          initialEditorialResolvedById: user.sub,
          initialEditorialResolution: "OVERRIDDEN_TO_REVIEW",
          initialEditorialResolutionRationale: rationale,
        },
      });

      const transitioned = await this.transitions.apply(tx, {
        manuscriptId,
        action: "OVERRIDE_PRE_REVIEW_REJECT",
        actor: user,
        reason:
          "The pre-review rejection recommendation was overridden and the manuscript was returned to initial editorial review.",
        metadata: {
          editorAssignmentId: assignment.id,
          resolution: "OVERRIDDEN_TO_REVIEW",
          rationale,
        },
      });

      return {
        assignment: updatedAssignment,
        recordedEmails: transitioned.recordedEmails,
      };
    });

    await this.events.dispatch(result.recordedEmails);
    return result.assignment;
  }
}
