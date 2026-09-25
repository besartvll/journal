import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import {
  ConfirmReviewerSetDto,
    ExtendReviewerInvitationDeadlineDto,
  InviteReviewerDto,
  InviteReviewersDto,
  ReplaceReviewerDto,
  WithdrawReviewerAssignmentDto,
  ReviewerSelfWithdrawDto,
  RequestReviewDeadlineExtensionDto,
  ReviewDeadlineExtensionDecisionDto,
  ReviewerResponseDto,
} from "./dto";
import { ReviewerAssignmentsService } from "./reviewer-assignments.service";

@ApiBearerAuth()
@ApiTags("reviewer assignments")
@Controller("reviewer-assignments")
export class ReviewerAssignmentsController {
  constructor(private readonly assignments: ReviewerAssignmentsService) {}

  @Get()
  @Permissions(PERMISSIONS.reviewsRead, PERMISSIONS.reviewersInvite)
  list(@CurrentUser() user: RequestUser) {
    return this.assignments.list(user);
  }

  @Post("invite")
  @Permissions(PERMISSIONS.reviewersInvite)
  invite(@Body() dto: InviteReviewerDto, @CurrentUser() user: RequestUser) {
    return this.assignments.invite(dto, user);
  }

  @Post("invite-batch")
  @Permissions(PERMISSIONS.reviewersInvite)
  inviteBatch(
    @Body() dto: InviteReviewersDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.inviteMany(dto, user);
  }

  @Post("confirm-set")
  @Permissions(PERMISSIONS.reviewersInvite)
  confirmReviewerSet(
    @Body() dto: ConfirmReviewerSetDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.confirmReviewerSet(dto, user);
  }
  @Patch(":id/replace")
  @Permissions(PERMISSIONS.reviewersInvite)
  replace(
    @Param("id") id: string,
    @Body() dto: ReplaceReviewerDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.replace(id, dto, user);
  }

  @Patch(":id/withdraw")
  @Permissions(PERMISSIONS.reviewersInvite)
  withdraw(
    @Param("id") id: string,
    @Body() dto: WithdrawReviewerAssignmentDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.withdraw(id, dto, user);
  }

  @Patch(":id/reviewer-withdraw")
  @Permissions(PERMISSIONS.reviewsSubmit)
  reviewerWithdraw(
    @Param("id") id: string,
    @Body() dto: ReviewerSelfWithdrawDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.reviewerWithdraw(id, dto, user);
  }
  @Patch(":id/invitation-deadline")
  @Permissions(PERMISSIONS.reviewersInvite)
  extendInvitationDeadline(
    @Param("id") id: string,
    @Body() dto: ExtendReviewerInvitationDeadlineDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.extendInvitationDeadline(id, dto, user);
  }
  @Patch(":id/expire")
  @Permissions(PERMISSIONS.reviewersInvite)
  expire(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.assignments.expire(id, user);
  }

  @Post(":id/deadline-extension")
  @Permissions(PERMISSIONS.reviewsSubmit)
  requestDeadlineExtension(
    @Param("id") id: string,
    @Body() dto: RequestReviewDeadlineExtensionDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.requestDeadlineExtension(id, dto, user);
  }

  @Patch(":id/deadline-extension/:requestId/approve")
  @Permissions(PERMISSIONS.reviewersInvite)
  approveDeadlineExtension(
    @Param("id") id: string,
    @Param("requestId") requestId: string,
    @Body() dto: ReviewDeadlineExtensionDecisionDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.approveDeadlineExtension(
      id,
      requestId,
      dto,
      user,
    );
  }

  @Patch(":id/deadline-extension/:requestId/reject")
  @Permissions(PERMISSIONS.reviewersInvite)
  rejectDeadlineExtension(
    @Param("id") id: string,
    @Param("requestId") requestId: string,
    @Body() dto: ReviewDeadlineExtensionDecisionDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.rejectDeadlineExtension(
      id,
      requestId,
      dto,
      user,
    );
  }
  @Patch(":id/respond")
  @Permissions(PERMISSIONS.reviewsSubmit)
  respond(
    @Param("id") id: string,
    @Body() dto: ReviewerResponseDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.respond(id, dto, user);
  }
}



