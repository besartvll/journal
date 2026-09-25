import { Body, Controller, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsIn, IsString, MinLength } from "class-validator";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { EditorialRecommendationsService } from "./editorial-recommendations.service";

const recommendations = [
  "ACCEPT",
  "MINOR_REVISION",
  "MAJOR_REVISION",
  "REJECT",
  "RESUBMIT_FOR_REVIEW",
] as const;

export class EditorialRecommendationDto {
  @IsString()
  @IsIn(recommendations)
  recommendation!: (typeof recommendations)[number];

  @IsString()
  @MinLength(1)
  rationale!: string;
}

export class EditorialRationaleDto {
  @IsString()
  @MinLength(1)
  rationale!: string;
}

@ApiBearerAuth()
@ApiTags("editorial recommendations")
@Controller("editorial-recommendations")
export class EditorialRecommendationsController {
  constructor(
    private readonly recommendationsService: EditorialRecommendationsService,
  ) {}

  @Post("manuscript/:manuscriptId")
  @Permissions(PERMISSIONS.decisionsRecommend)
  recommend(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: EditorialRecommendationDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.recommendationsService.recommend(
      {
        manuscriptId,
        recommendation: dto.recommendation,
        rationale: dto.rationale,
      },
      user,
    );
  }

  @Post("manuscript/:manuscriptId/initial-review/start")
  @Permissions(PERMISSIONS.decisionsRecommend)
  startInitialReview(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.recommendationsService.startInitialReview(manuscriptId, user);
  }

  @Post("manuscript/:manuscriptId/pre-review-reject")
  @Permissions(PERMISSIONS.decisionsRecommend)
  recommendPreReviewReject(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: EditorialRationaleDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.recommendationsService.recommendPreReviewReject(
      manuscriptId,
      dto.rationale,
      user,
    );
  }

  @Post("manuscript/:manuscriptId/pre-review-reject/override")
  @Permissions(PERMISSIONS.decisionsApprove)
  overridePreReviewReject(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: EditorialRationaleDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.recommendationsService.overridePreReviewReject(
      manuscriptId,
      dto.rationale,
      user,
    );
  }
}
