import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { IsUUID } from "class-validator";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { AssignHandlingEditorDto } from "./dto";
import { EditorAssignmentsService } from "./editor-assignments.service";

class EligibleEditorQueryDto {
  @IsUUID()
  journalId!: string;
}

@ApiBearerAuth()
@ApiTags("editor assignments")
@Controller("editor-assignments")
export class EditorAssignmentsController {
  constructor(private readonly assignments: EditorAssignmentsService) {}

  @Get("eligible")
  @Permissions(PERMISSIONS.manuscriptsAssignEditor)
  eligible(
    @Query() query: EligibleEditorQueryDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.eligible(query.journalId, user);
  }

  @Get("manuscript/:manuscriptId")
  @Permissions(
    PERMISSIONS.manuscriptsAssignEditor,
    PERMISSIONS.manuscriptsReadAssigned,
  )
  history(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.history(manuscriptId, user);
  }

  @Post("manuscript/:manuscriptId")
  @Permissions(PERMISSIONS.manuscriptsAssignEditor)
  assign(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: AssignHandlingEditorDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.assignments.assign(manuscriptId, dto, user);
  }
}
