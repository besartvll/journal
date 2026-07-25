import {
  Body,
  ConflictException,
  Controller,
  NotFoundException,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
} from "class-validator";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";

class ReviewReportDto {
  @IsUUID()
  assignmentId!: string;

  @IsUUID()
  versionId!: string;

  @IsString()
  recommendation!: string;

  @IsOptional()
  @IsString()
  confidentialCommentsToEditor?: string;

  @IsString()
  commentsToAuthors!: string;

  @IsOptional()
  @IsString()
  conflictOfInterestDeclaration?: string;

  @IsArray()
  answers: Array<{ questionId: string; value: unknown }> = [];

  @IsBoolean()
  draft = true;
}

@ApiBearerAuth()
@ApiTags("review reports")
@Controller("review-reports")
export class ReviewReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Post()
  @Permissions(PERMISSIONS.reviewsSubmit)
  async save(@Body() dto: ReviewReportDto, @CurrentUser() user: RequestUser) {
    const assignment = await this.prisma.reviewerAssignment.findFirst({
      where: {
        id: dto.assignmentId,
        versionId: dto.versionId,
        active: true,
        reviewer: { userId: user.sub, active: true },
        status: {
          in: ["ACCEPTED", "REVIEW_IN_PROGRESS", "DUE_SOON", "OVERDUE"],
        },
      },
      include: {
        reviewReports: { orderBy: { updatedAt: "desc" }, take: 1 },
      },
    });
    if (!assignment) throw new NotFoundException("Assignment not found");
    const existing = assignment.reviewReports[0];
    if (existing?.lockedAt) {
      throw new ConflictException("Submitted review is locked");
    }
    const submittedAt = dto.draft ? null : new Date();
    const report = await this.prisma.$transaction(async (tx) => {
      const saved = existing
        ? await tx.reviewReport.update({
            where: { id: existing.id },
            data: {
              recommendation: dto.recommendation,
              confidentialCommentsToEditor: dto.confidentialCommentsToEditor,
              commentsToAuthors: dto.commentsToAuthors,
              conflictOfInterestDeclaration: dto.conflictOfInterestDeclaration,
              draft: dto.draft,
              submittedAt,
              lockedAt: submittedAt,
            },
          })
        : await tx.reviewReport.create({
            data: {
              assignmentId: dto.assignmentId,
              versionId: dto.versionId,
              recommendation: dto.recommendation,
              confidentialCommentsToEditor: dto.confidentialCommentsToEditor,
              commentsToAuthors: dto.commentsToAuthors,
              conflictOfInterestDeclaration: dto.conflictOfInterestDeclaration,
              draft: dto.draft,
              submittedAt,
              lockedAt: submittedAt,
            },
          });
      await tx.reviewAnswer.deleteMany({ where: { reportId: saved.id } });
      if (dto.answers.length) {
        await tx.reviewAnswer.createMany({
          data: dto.answers.map((answer) => ({
            reportId: saved.id,
            questionId: answer.questionId,
            value: answer.value as never,
          })),
        });
      }
      if (!dto.draft) {
        await tx.reviewerAssignment.update({
          where: { id: dto.assignmentId },
          data: {
            status: "COMPLETED",
            reviewSubmittedAt: submittedAt,
            reviewAcknowledgmentSent: true,
          },
        });
      }
      return saved;
    });
    return report;
  }

  @Patch(":id/reopen")
  @Permissions(PERMISSIONS.reviewsReopen)
  async reopen(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    const report = await this.prisma.reviewReport.findFirst({
      where: {
        id,
        assignment: {
          manuscript: {
            journalId: user.journalIds.length
              ? { in: user.journalIds }
              : undefined,
          },
        },
      },
    });
    if (!report) throw new NotFoundException("Review report not found");
    return this.prisma.reviewReport.update({
      where: { id: report.id },
      data: {
        draft: true,
        lockedAt: null,
        reopenedAt: new Date(),
        reopenedById: user.sub,
      },
    });
  }
}
