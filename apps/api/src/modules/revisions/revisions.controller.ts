import { Controller, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import {
  CurrentUser,
  RequestUser,
} from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { RevisionsService } from "./revisions.service";

@ApiBearerAuth()
@ApiTags("revisions")
@Controller("revisions")
export class RevisionsController {
  constructor(private readonly revisions: RevisionsService) {}

  @Post("manuscript/:manuscriptId/start")
  @Permissions(PERMISSIONS.revisionsSubmit)
  startRevision(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.revisions.startRevision(manuscriptId, user);
  }

  @Post("manuscript/:manuscriptId/submit")
  @Permissions(PERMISSIONS.revisionsSubmit)
  submitRevision(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.revisions.submitRevision(manuscriptId, user);
  }
}