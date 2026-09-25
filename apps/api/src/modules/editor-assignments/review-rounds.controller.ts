import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { ConfirmRoundHandlingEditorDto, StartReviewRoundDto } from "./dto";
import { ReviewRoundsService } from "./review-rounds.service";

@ApiBearerAuth()
@ApiTags("review rounds")
@Controller("review-rounds")
export class ReviewRoundsController {
  constructor(private readonly rounds: ReviewRoundsService) {}

  @Get("manuscript/:manuscriptId")
  @Permissions(
    PERMISSIONS.manuscriptsReadAssigned,
    PERMISSIONS.manuscriptsReadAll,
  )
  list(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.rounds.list(manuscriptId, user);
  }

  @Post("manuscript/:manuscriptId/start")
  @Permissions(PERMISSIONS.reviewersInvite)
  start(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: StartReviewRoundDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.rounds.start(manuscriptId, dto, user);
  }
  @Post(":roundId/confirm-handling-editor")
  @Permissions(PERMISSIONS.manuscriptsAssignEditor)
  confirmHandlingEditor(
    @Param("roundId") roundId: string,
    @Body() dto: ConfirmRoundHandlingEditorDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.rounds.confirmHandlingEditor(roundId, dto, user);
  }
}


