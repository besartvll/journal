import { Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsOptional, IsString, IsUUID } from "class-validator";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { ReviewScheduleService } from "./review-schedule.service";

class ScheduleFilterDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsUUID()
  handlingEditorId?: string;

  @IsOptional()
  @IsUUID()
  journalId?: string;
}

@ApiBearerAuth()
@ApiTags("review schedule")
@Controller("review-schedule")
export class ReviewScheduleController {
  constructor(private readonly schedule: ReviewScheduleService) {}

  @Get()
  @Permissions(PERMISSIONS.reviewersInvite)
  list(@Query() query: ScheduleFilterDto, @CurrentUser() user: RequestUser) {
    return this.schedule.list(query, user);
  }
}
