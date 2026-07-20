import { Body, Controller, Param, Patch, Post } from "@nestjs/common";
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
  async save(@Body() dto: ReviewReportDto) {
    const report = await this.prisma.reviewReport.create({
      data: {
        assignmentId: dto.assignmentId,
        versionId: dto.versionId,
        recommendation: dto.recommendation,
        confidentialCommentsToEditor: dto.confidentialCommentsToEditor,
        commentsToAuthors: dto.commentsToAuthors,
        conflictOfInterestDeclaration: dto.conflictOfInterestDeclaration,
        draft: dto.draft,
        submittedAt: dto.draft ? undefined : new Date(),
        lockedAt: dto.draft ? undefined : new Date(),
        answers: {
          create: dto.answers.map((answer) => ({
            questionId: answer.questionId,
            value: answer.value as never,
          })),
        },
      },
    });
    if (!dto.draft) {
      await this.prisma.reviewerAssignment.update({
        where: { id: dto.assignmentId },
        data: {
          status: "COMPLETED",
          reviewSubmittedAt: new Date(),
          reviewAcknowledgmentSent: true,
        },
      });
    }
    return report;
  }

  @Patch(":id/reopen")
  @Permissions(PERMISSIONS.reviewsRead)
  reopen(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.prisma.reviewReport.update({
      where: { id },
      data: {
        draft: true,
        lockedAt: null,
        reopenedAt: new Date(),
        reopenedById: user.sub,
      },
    });
  }
}
