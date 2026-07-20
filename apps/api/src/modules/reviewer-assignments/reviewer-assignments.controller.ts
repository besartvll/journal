import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { InviteReviewerDto, ReviewerResponseDto } from "./dto";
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
