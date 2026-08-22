import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  ValidateIf,
} from "class-validator";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { ReviewReportsService } from "./review-reports.service";

const recommendations = [
  "ACCEPT",
  "MINOR_REVISION",
  "MAJOR_REVISION",
  "REJECT",
  "RESUBMIT_FOR_REVIEW",
] as const;

export class ReviewReportDto {
  @IsUUID()
  assignmentId!: string;

  @ValidateIf(
    (dto: ReviewReportDto) =>
      !dto.draft ||
      (typeof dto.recommendation === "string" &&
        dto.recommendation.trim().length > 0),
  )
  @IsString()
  @IsIn(recommendations)
  recommendation?: (typeof recommendations)[number];

  @IsOptional()
  @IsString()
  overallAssessment?: string;

  @IsOptional()
  @IsString()
  originalityAssessment?: string;

  @IsOptional()
  @IsString()
  methodologyAssessment?: string;

  @IsOptional()
  @IsString()
  literatureReviewAssessment?: string;

  @IsOptional()
  @IsString()
  clarityStructureAssessment?: string;

  @IsOptional()
  @IsString()
  academicContributionAssessment?: string;

  @IsOptional()
  @IsString()
  ethicsConcerns?: string;

  @IsOptional()
  @IsUUID()
  annotatedFileId?: string;

  @IsOptional()
  @IsString()
  confidentialCommentsToEditor?: string;

  @IsOptional()
  @IsString()
  commentsToAuthors?: string;

  @IsOptional()
  @IsString()
  conflictOfInterestDeclaration?: string;

  @IsOptional()
  @IsArray()
  answers: Array<{ questionId: string; value: unknown }> = [];

  @IsBoolean()
  draft = true;
}

@ApiBearerAuth()
@ApiTags("review reports")
@Controller("review-reports")
export class ReviewReportsController {
  constructor(private readonly reports: ReviewReportsService) {}

  @Get("assignment/:assignmentId")
  @Permissions(PERMISSIONS.reviewsRead, PERMISSIONS.reviewsSubmit)
  get(
    @Param("assignmentId") assignmentId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.reports.get(assignmentId, user);
  }

  @Post()
  @Permissions(PERMISSIONS.reviewsSubmit)
  save(@Body() dto: ReviewReportDto, @CurrentUser() user: RequestUser) {
    return this.reports.save(dto, user);
  }

  @Patch(":id/reopen")
  @Permissions(PERMISSIONS.reviewsReopen)
  reopen(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.reports.reopen(id, user);
  }
}
