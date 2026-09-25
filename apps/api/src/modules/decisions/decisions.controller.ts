import { Body, Controller, Get, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { CreateDecisionDto, PreviewDecisionLetterDto } from "./dto";
import { DecisionsService } from "./decisions.service";

@ApiBearerAuth()
@ApiTags("decisions")
@Controller("decisions")
export class DecisionsController {
  constructor(private readonly decisions: DecisionsService) {}

  @Get()
  @Permissions(PERMISSIONS.decisionsView, PERMISSIONS.decisionsRecommend)
  list(@CurrentUser() user: RequestUser) {
    return this.decisions.list(user);
  }
  @Post("preview-letter")
  @Permissions(PERMISSIONS.decisionsApprove)
  previewLetter(
    @Body() dto: PreviewDecisionLetterDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.decisions.previewLetter(dto, user);
  }


  @Post()
  @Permissions(PERMISSIONS.decisionsApprove)
  create(@Body() dto: CreateDecisionDto, @CurrentUser() user: RequestUser) {
    return this.decisions.create(dto, user);
  }
}
