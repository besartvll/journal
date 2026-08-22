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

      const transitioned = await this.transitions.apply(tx, {
        manuscriptId: manuscript.id,
        action: "RECOMMEND_EDITORIAL_DECISION",
        actor: user,
        reason: `Handling Editor recommended ${input.recommendation}.`,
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
}