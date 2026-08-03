import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import {
  InviteReviewerDto,
  InviteReviewersDto,
  ReplaceReviewerDto,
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

  @Patch(":id/replace")
  @Permissions(PERMISSIONS.reviewersInvite)
  replace(
    @Param("id") id: string,
    @Body() dto: ReplaceReviewerDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.replace(id, dto, user);
  }

  @Patch(":id/expire")
  @Permissions(PERMISSIONS.reviewersInvite)
  expire(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.assignments.expire(id, user);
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
