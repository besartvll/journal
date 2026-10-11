import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import {
  AssignJournalStaffDto,
  AssignManagingEditorDto,
  CreateIssueDto,
  CreateJournalDto,
  CreateVolumeDto,
  ScheduleIssuePublicationDto,
  UpdateIssueDto,
  UpdateJournalDto,
  UpdateVolumeDto,
} from "./dto";
import { JournalsService } from "./journals.service";

@ApiBearerAuth()
@ApiTags("journals")
@Controller("journals")
export class JournalsController {
  constructor(private readonly journals: JournalsService) {}

  @Get()
  @Permissions(
    PERMISSIONS.journalsView,
    PERMISSIONS.journalsManage,
    PERMISSIONS.settingsManage,
  )
  list() {
    return this.journals.listPublic();
  }

  @Get("admin")
  @Permissions(PERMISSIONS.journalsUpdate, PERMISSIONS.journalsManage)
  adminList(@CurrentUser() user: RequestUser) {
    return this.journals.listAdmin(user);
  }

  @Post("admin")
  @Permissions(PERMISSIONS.journalsCreate)
  create(@Body() dto: CreateJournalDto, @CurrentUser() user: RequestUser) {
    return this.journals.create(dto, user);
  }

  @Get("admin/:id")
  @Permissions(PERMISSIONS.journalsUpdate, PERMISSIONS.journalsManage)
  adminDetail(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.journals.findAdmin(id, user);
  }

  @Put("admin/:id")
  @Permissions(PERMISSIONS.journalsUpdate, PERMISSIONS.journalsManage)
  update(
    @Param("id") id: string,
    @Body() dto: UpdateJournalDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.update(id, dto, user);
  }

  @Post("admin/:id/volumes")
  @Permissions(PERMISSIONS.journalsUpdate, PERMISSIONS.journalsManage)
  createVolume(
    @Param("id") id: string,
    @Body() dto: CreateVolumeDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.createVolume(id, dto, user);
  }

  @Put("admin/:id/volumes/:volumeId")
  @Permissions(PERMISSIONS.journalsUpdate, PERMISSIONS.journalsManage)
  updateVolume(
    @Param("id") id: string,
    @Param("volumeId") volumeId: string,
    @Body() dto: UpdateVolumeDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.updateVolume(id, volumeId, dto, user);
  }

  @Post("admin/:id/volumes/:volumeId/issues")
  @Permissions(PERMISSIONS.journalsUpdate, PERMISSIONS.journalsManage)
  createIssue(
    @Param("id") id: string,
    @Param("volumeId") volumeId: string,
    @Body() dto: CreateIssueDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.createIssue(id, volumeId, dto, user);
  }

  @Put("admin/:id/volumes/:volumeId/issues/:issueId")
  @Permissions(PERMISSIONS.journalsUpdate, PERMISSIONS.journalsManage)
  updateIssue(
    @Param("id") id: string,
    @Param("volumeId") volumeId: string,
    @Param("issueId") issueId: string,
    @Body() dto: UpdateIssueDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.updateIssue(id, volumeId, issueId, dto, user);
  }

  @Post("admin/:id/volumes/:volumeId/issues/:issueId/publish")
  @Permissions(PERMISSIONS.issuesPublish)
  publishIssue(
    @Param("id") id: string,
    @Param("volumeId") volumeId: string,
    @Param("issueId") issueId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.publishIssue(id, volumeId, issueId, user);
  }

  @Post("admin/:id/volumes/:volumeId/issues/:issueId/schedule")
  @Permissions(PERMISSIONS.issuesSchedulePublication)
  scheduleIssuePublication(
    @Param("id") id: string,
    @Param("volumeId") volumeId: string,
    @Param("issueId") issueId: string,
    @Body() dto: ScheduleIssuePublicationDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.scheduleIssuePublication(
      id,
      volumeId,
      issueId,
      dto,
      user,
    );
  }

  @Patch("admin/:id/volumes/:volumeId/issues/:issueId/reschedule")
  @Permissions(PERMISSIONS.issuesSchedulePublication)
  rescheduleIssuePublication(
    @Param("id") id: string,
    @Param("volumeId") volumeId: string,
    @Param("issueId") issueId: string,
    @Body() dto: ScheduleIssuePublicationDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.rescheduleIssuePublication(
      id,
      volumeId,
      issueId,
      dto,
      user,
    );
  }

  @Delete("admin/:id/volumes/:volumeId/issues/:issueId/schedule")
  @Permissions(PERMISSIONS.issuesSchedulePublication)
  cancelIssuePublicationSchedule(
    @Param("id") id: string,
    @Param("volumeId") volumeId: string,
    @Param("issueId") issueId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.cancelIssuePublicationSchedule(
      id,
      volumeId,
      issueId,
      user,
    );
  }
  @Patch("admin/:id/activate")
  @Permissions(PERMISSIONS.journalsActivate)
  activate(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.journals.activate(id, user);
  }

  @Patch("admin/:id/deactivate")
  @Permissions(PERMISSIONS.journalsDeactivate)
  deactivate(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.journals.deactivate(id, user);
  }

  @Get("admin/:id/staff")
  @Permissions(PERMISSIONS.journalsManageStaff)
  staff(@Param("id") id: string) {
    return this.journals.staff(id);
  }

  @Put("admin/:id/staff/managing-editor")
  @Permissions(PERMISSIONS.journalsManageStaff)
  assignManagingEditor(
    @Param("id") id: string,
    @Body() dto: AssignManagingEditorDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.assignManagingEditor(id, dto, user);
  }
  @Put("admin/:id/staff/editor-in-chief")
  @Permissions(PERMISSIONS.journalsManageStaff)
  assignEditorInChief(
    @Param("id") id: string,
    @Body() dto: AssignJournalStaffDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.assignEditorInChief(id, dto, user);
  }

  @Post("admin/:id/staff/handling-editors")
  @Permissions(PERMISSIONS.journalsManageStaff)
  assignHandlingEditor(
    @Param("id") id: string,
    @Body() dto: AssignJournalStaffDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.assignHandlingEditor(id, dto, user);
  }

  @Post("admin/:id/staff/production-editors")
  @Permissions(PERMISSIONS.journalsManageStaff)
  assignProductionEditor(
    @Param("id") id: string,
    @Body() dto: AssignJournalStaffDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.assignProductionEditor(id, dto, user);
  }

  @Delete("admin/:id/staff/:assignmentId")
  @Permissions(PERMISSIONS.journalsManageStaff)
  removeEditorialStaff(
    @Param("id") id: string,
    @Param("assignmentId") assignmentId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.journals.removeEditorialStaff(id, assignmentId, user);
  }
  @Get(":id/settings")
  @Permissions(PERMISSIONS.settingsManage)
  settings(@Param("id") id: string) {
    return this.journals.settings(id);
  }
}
