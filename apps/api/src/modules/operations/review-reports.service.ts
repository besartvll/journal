import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@jms/database";
import { ROLE_KEYS } from "@jms/shared";
import type { RequestUser } from "../../common/current-user.decorator";
import { isPrismaErrorCode } from "../../common/prisma-errors";
import { PrismaService } from "../../prisma/prisma.service";
import { ManuscriptTransitionService } from "../workflow/manuscript-transition.service";
import { WorkflowEventsService } from "../workflow/workflow-events.service";
import type { ReviewReportDto } from "./review-reports.controller";

const reportFields = [
  "recommendation",
  "overallAssessment",
  "originalityAssessment",
  "methodologyAssessment",
  "literatureReviewAssessment",
  "clarityStructureAssessment",
  "academicContributionAssessment",
  "commentsToAuthors",
  "conflictOfInterestDeclaration",
] as const;

@Injectable()
export class ReviewReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: ManuscriptTransitionService,
    private readonly events: WorkflowEventsService,
  ) {}

  async get(assignmentId: string, user: RequestUser) {
    const assignment = await this.prisma.reviewerAssignment.findFirst({
      where: this.assignmentScope(assignmentId, user),
      select: {
        id: true,
        assignmentId: true,
        status: true,
        reviewDueAt: true,
        reviewRound: {
          select: { id: true, roundNumber: true, status: true },
        },
        reviewReports: {
          include: { answers: true },
          orderBy: { updatedAt: "desc" },
          take: 1,
        },
      },
    });
    if (!assignment) throw new NotFoundException("Assignment not found");
    return assignment;
  }

  async save(dto: ReviewReportDto, user: RequestUser) {
    if (user.activeRoleKey !== ROLE_KEYS.reviewer) {
      throw new ForbiddenException("The active Reviewer workspace is required");
    }
    const result = await this.prisma
      .$transaction(async (tx) => {
        const candidate = await tx.reviewerAssignment.findFirst({
          where: {
            id: dto.assignmentId,
            active: true,
            reviewer: { userId: user.sub, active: true },
          },
          select: { reviewRoundId: true },
        });
        if (!candidate?.reviewRoundId) {
          throw new NotFoundException("Assignment not found");
        }
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`review-round:${candidate.reviewRoundId}`}))`;
        const assignment = await tx.reviewerAssignment.findFirst({
          where: {
            id: dto.assignmentId,
            active: true,
            invitationResponse: "ACCEPTED",
            confidentialityAgreementAccepted: true,
            reviewer: { userId: user.sub, active: true },
            status: {
              in: [
                "ACCEPTED",
                "REVIEW_IN_PROGRESS",
                "DUE_SOON",
                "OVERDUE",
                "COMPLETED",
              ],
            },
          },
          include: {
            reviewer: true,
            reviewRound: true,
            version: { select: { versionId: true } },
            reviewReports: { orderBy: { updatedAt: "desc" }, take: 1 },
            manuscript: {
              select: {
                id: true,
                manuscriptId: true,
                title: true,
                status: true,
                handlingEditorId: true,
              },
            },
          },
        });
        if (!assignment?.reviewRound)
          throw new NotFoundException("Assignment not found");
        const reviewBlockedStatuses = new Set([
          "DESK_REJECTED",
          "MAJOR_REVISION_REQUESTED",
          "MINOR_REVISION_REQUESTED",
          "ACCEPTED",
          "REJECTED",
          "WITHDRAWN",
          "IN_COPYEDITING",
          "PROOFS_SENT",
          "PROOF_CORRECTIONS_RECEIVED",
          "READY_FOR_PUBLICATION",
          "PUBLISHED",
          "ARCHIVED",
        ]);

        if (reviewBlockedStatuses.has(assignment.manuscript.status)) {
          throw new ConflictException(
            "The manuscript is no longer available for reviewer assessment",
          );
        }
        const existing = assignment.reviewReports[0];
        if (existing?.lockedAt) {
          throw new ConflictException("Submitted review is locked");
        }
        if (!dto.draft) this.validateFinal(dto);
        if (dto.annotatedFileId) {
          await this.assertAnnotation(
            tx,
            dto.annotatedFileId,
            assignment.manuscriptId,
            assignment.versionId,
            user,
          );
        }

        const submittedAt = dto.draft ? null : new Date();
        const reportData = {
          recommendation:
            dto.recommendation ?? existing?.recommendation ?? "DRAFT",
          recommendationCode:
            dto.recommendation && dto.recommendation.trim().length > 0
              ? dto.recommendation
              : null,
          overallAssessment: clean(dto.overallAssessment),
          originalityAssessment: clean(dto.originalityAssessment),
          methodologyAssessment: clean(dto.methodologyAssessment),
          literatureReviewAssessment: clean(dto.literatureReviewAssessment),
          clarityStructureAssessment: clean(dto.clarityStructureAssessment),
          academicContributionAssessment: clean(
            dto.academicContributionAssessment,
          ),
          ethicsConcerns: clean(dto.ethicsConcerns),
          annotatedFileId: dto.annotatedFileId,
          confidentialCommentsToEditor: clean(dto.confidentialCommentsToEditor),
          commentsToAuthors:
            clean(dto.commentsToAuthors) ?? existing?.commentsToAuthors ?? "",
          conflictOfInterestDeclaration: clean(
            dto.conflictOfInterestDeclaration,
          ),
          draft: dto.draft,
          submittedAt,
          lockedAt: submittedAt,
        };
        const report = existing
          ? await tx.reviewReport.update({
              where: { id: existing.id },
              data: reportData,
            })
          : await tx.reviewReport.create({
              data: {
                ...reportData,
                assignmentId: assignment.id,
                versionId: assignment.versionId,
                reviewRoundId: assignment.reviewRound.id,
              },
            });
        await tx.reviewAnswer.deleteMany({ where: { reportId: report.id } });
        if (dto.answers?.length) {
          await tx.reviewAnswer.createMany({
            data: dto.answers.map((answer) => ({
              reportId: report.id,
              questionId: answer.questionId,
              value: answer.value as Prisma.InputJsonValue,
            })),
          });
        }

        const recordedEmails = await this.events.record(tx, {
          actor: user,
          action: dto.draft
            ? "workflow.review_draft_saved"
            : "workflow.review_submitted",
          entityType: "ReviewReport",
          entityId: report.id,
          manuscriptId: assignment.manuscriptId,
          versionId: assignment.versionId,
          reviewRoundId: assignment.reviewRound.id,
          newValues: {
            draft: dto.draft,
            recommendation: dto.draft ? undefined : dto.recommendation,
          },
          title: dto.draft
            ? `Review draft saved - ${assignment.manuscript.manuscriptId}`
            : `Review submitted - ${assignment.manuscript.manuscriptId}`,
          body: dto.draft
            ? "A Reviewer's draft was saved."
            : "A Reviewer submitted a final report.",
          recipients: [],
        });

        if (!dto.draft) {
          const finalized = await tx.reviewerAssignment.updateMany({
            where: {
              id: assignment.id,
              reviewSubmittedAt: null,
              status: {
                in: ["ACCEPTED", "REVIEW_IN_PROGRESS", "DUE_SOON", "OVERDUE"],
              },
            },
            data: {
              status: "COMPLETED",
              reviewSubmittedAt: submittedAt,
              recommendation: dto.recommendation,
              reviewAcknowledgmentSent: true,
            },
          });
          if (finalized.count !== 1) {
            throw new ConflictException("Review has already been submitted");
          }
          const workload = await tx.reviewer.updateMany({
            where: {
              id: assignment.reviewerId,
              currentActiveReviews: { gt: 0 },
            },
            data: {
              currentActiveReviews: { decrement: 1 },
              totalReviewsCompleted: { increment: 1 },
              lastReviewCompletedAt: submittedAt,
            },
          });
          if (workload.count !== 1) {
            throw new ConflictException(
              "Reviewer workload state is inconsistent",
            );
          }
          const editor = assignment.manuscript.handlingEditorId
            ? await tx.user.findUnique({
                where: { id: assignment.manuscript.handlingEditorId },
                select: { id: true, email: true },
              })
            : null;
          if (editor) {
            recordedEmails.push(
              ...(await this.events.record(tx, {
                actor: user,
                action: "workflow.review_received",
                entityType: "ReviewReport",
                entityId: report.id,
                manuscriptId: assignment.manuscriptId,
                versionId: assignment.versionId,
                reviewRoundId: assignment.reviewRound.id,
                title: `Review Received - ${assignment.manuscript.manuscriptId}`,
                body: [
                  "Dear Handling Editor,",
                  "",
                  `A peer-review report has been submitted for the manuscript "${assignment.manuscript.title}".`,
                  "",
                  `Manuscript ID: ${assignment.manuscript.manuscriptId}`,
                  `Version: ${assignment.version.versionId}`,
                  `Review Round: ${assignment.reviewRound.roundNumber}`,
                  "",
                  "The reviewer's report is now available in your Handling Editor workspace for editorial assessment.",
                  "",
                  "Please review the submitted report and, once the review requirements for this round have been satisfied, submit your editorial recommendation to the Managing Editor.",
                  "",
                  "Thank you for overseeing the peer-review process for this manuscript.",
                  "",
                  "Kind regards,",
                  "Editorial Office",
                  "Journal of Economy and its Applications",
                ].join("\n"),
                recipients: [
                  {
                    userId: editor.id,
                    email: editor.email,
                    recipientType: "Handling Editor",
                  },
                ],
              })),
            );
          }
          const completed = await tx.reviewReport.count({
            where: {
              reviewRoundId: assignment.reviewRound.id,
              draft: false,
              submittedAt: { not: null },
              lockedAt: { not: null },
            },
          });
          if (completed >= assignment.reviewRound.requiredReviewCount) {
            const transitioned = await this.transitions.apply(tx, {
              manuscriptId: assignment.manuscriptId,
              action: "COMPLETE_REVIEWS",
              actor: user,
              reason: `${completed} final reports completed review round ${assignment.reviewRound.roundNumber}.`,
              metadata: { reviewRoundId: assignment.reviewRound.id },
            });
            recordedEmails.push(...transitioned.recordedEmails);
          }
        }
        return { report, recordedEmails };
      })
      .catch((error) => {
        if (isPrismaErrorCode(error, "P2002")) {
          throw new ConflictException(
            "A review report already exists for this assignment",
          );
        }
        throw error;
      });
    await this.events.dispatch(result.recordedEmails);
    return result.report;
  }

  async reopen(id: string, user: RequestUser) {
    const result = await this.prisma.$transaction(async (tx) => {
      const candidate = await tx.reviewReport.findUnique({
        where: { id },
        select: { reviewRoundId: true },
      });
      if (!candidate?.reviewRoundId) {
        throw new NotFoundException("Review report not found");
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`review-round:${candidate.reviewRoundId}`}))`;
      const report = await tx.reviewReport.findFirst({
        where: {
          id,
          draft: false,
          assignment: {
            manuscript: {
              status: { in: ["UNDER_REVIEW", "REVIEWS_COMPLETED"] },
              journalId: user.journalIds.length
                ? { in: user.journalIds }
                : undefined,
              ...(user.activeRoleKey === ROLE_KEYS.handlingEditor
                ? {
                    editorAssignments: {
                      some: { editorId: user.sub, active: true },
                    },
                  }
                : {}),
            },
          },
        },
        include: {
          assignment: {
            include: {
              manuscript: { select: { status: true, manuscriptId: true } },
            },
          },
        },
      });
      if (!report) throw new NotFoundException("Review report not found");
      const updated = await tx.reviewReport.update({
        where: { id: report.id },
        data: {
          draft: true,
          lockedAt: null,
          reopenedAt: new Date(),
          reopenedById: user.sub,
        },
      });
      await tx.reviewerAssignment.update({
        where: { id: report.assignmentId },
        data: { status: "REVIEW_IN_PROGRESS", reviewSubmittedAt: null },
      });
      const workload = await tx.reviewer.updateMany({
        where: {
          id: report.assignment.reviewerId,
          totalReviewsCompleted: { gt: 0 },
        },
        data: {
          currentActiveReviews: { increment: 1 },
          totalReviewsCompleted: { decrement: 1 },
        },
      });
      if (workload.count !== 1) {
        throw new ConflictException("Reviewer workload state is inconsistent");
      }
      const recordedEmails =
        report.assignment.manuscript.status === "REVIEWS_COMPLETED"
          ? (
              await this.transitions.apply(tx, {
                manuscriptId: report.assignment.manuscriptId,
                action: "REOPEN_REVIEW",
                actor: user,
                reason: "A submitted Reviewer report was reopened.",
                metadata: { reportId: report.id },
              })
            ).recordedEmails
          : await this.events.record(tx, {
              actor: user,
              action: "workflow.review_reopened",
              entityType: "ReviewReport",
              entityId: report.id,
              manuscriptId: report.assignment.manuscriptId,
              versionId: report.assignment.versionId,
              reviewRoundId: report.assignment.reviewRoundId,
              title: "Review report reopened",
              body: "An editor reopened the report for Reviewer changes.",
              recipients: [],
            });
      return { updated, recordedEmails };
    });
    await this.events.dispatch(result.recordedEmails);
    return result.updated;
  }

  private validateFinal(dto: ReviewReportDto) {
    const missing = reportFields.filter((field) => !clean(dto[field]));
    if (missing.length) {
      throw new BadRequestException(
        `Final review is incomplete: ${missing.join(", ")}`,
      );
    }
  }

  private async assertAnnotation(
    tx: Prisma.TransactionClient,
    fileId: string,
    manuscriptId: string,
    versionId: string,
    user: RequestUser,
  ) {
    const file = await tx.manuscriptFile.findFirst({
      where: {
        id: fileId,
        manuscriptId,
        versionId,
        uploadedById: user.sub,
        active: true,
        category: "REVIEWER_ATTACHMENT",
        visibility: "EDITOR_ONLY",
        processingStatus: "UPLOADED",
        metadataSanitizedAt: { not: null },
      },
      select: { id: true },
    });
    if (!file) throw new BadRequestException("Review attachment is invalid");
  }

  private assignmentScope(
    assignmentId: string,
    user: RequestUser,
  ): Prisma.ReviewerAssignmentWhereInput {
    if (user.activeRoleKey === ROLE_KEYS.reviewer) {
      return { id: assignmentId, reviewer: { userId: user.sub } };
    }
    if (user.activeRoleKey === ROLE_KEYS.handlingEditor) {
      return { id: assignmentId, handlingEditorId: user.sub };
    }
    return {
      id: assignmentId,
      manuscript: {
        journalId: user.journalIds.length ? { in: user.journalIds } : undefined,
      },
    };
  }
}

function clean(value?: string | null) {
  const cleaned = value?.trim();
  return cleaned || undefined;
}
