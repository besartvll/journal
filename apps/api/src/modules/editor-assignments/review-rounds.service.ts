import {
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
import type { StartReviewRoundDto } from "./dto";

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
            reviewerName: true,
            status: true,
            invitationResponse: true,
            reviewDueAt: true,
            reviewSubmittedAt: true,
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
          status: "EDITOR_ASSIGNED",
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
          currentVersionId: true,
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
        select: { roundNumber: true },
      });
      const round = await tx.reviewRound.create({
        data: {
          manuscriptId,
          versionId: manuscript.currentVersionId,
          roundNumber: (latest?.roundNumber ?? 0) + 1,
          requiredReviewCount: dto.requiredReviewCount ?? 2,
          createdById: user.sub,
        },
      });
      const transitioned = await this.transitions.apply(tx, {
        manuscriptId,
        action: "BEGIN_REVIEWER_SELECTION",
        actor: user,
        reason: `Review round ${round.roundNumber} started with ${round.requiredReviewCount} required reviews.`,
        metadata: { reviewRoundId: round.id },
      });
      return { round, recordedEmails: transitioned.recordedEmails };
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
