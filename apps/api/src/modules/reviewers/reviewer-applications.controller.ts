import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import {
  BindLegacyReviewerJournalDto,
  CreateReviewerApplicationDto,
  FinalizeReviewerCvUploadDto,
  InitiateReviewerCvUploadDto,
  ReviewerApplicationDecisionDto,
  ReviewerApplicationListDto,
  ReviewerApplicationRequiredDecisionDto,
  ReviewerApplicationVerificationDto,
  UpdateReviewerApplicationDto,
  UpdateReviewerApplicationJelCodesDto,
  UpdateReviewerApplicationPublicationsDto,
} from "./reviewer-applications.dto";
import { ReviewerApplicationsService } from "./reviewer-applications.service";

@ApiBearerAuth()
@ApiTags("reviewer-applications")
@Controller("reviewer-applications")
export class ReviewerApplicationsController {
  constructor(private readonly applications: ReviewerApplicationsService) {}

  // ============================================================
  // Applicant endpoints
  // ============================================================

  @Get("me")
  getMine(@CurrentUser() user: RequestUser) {
    return this.applications.getMine(user);
  }

  @Get("mine/:id")
  getOwn(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.applications.getOwn(id, user);
  }

  @Post()
  create(
    @Body() dto: CreateReviewerApplicationDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.applications.create(dto, user);
  }

  @Patch(":id")
  update(
    @Param("id") id: string,
    @Body() dto: UpdateReviewerApplicationDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.applications.update(id, dto, user);
  }

  @Put(":id/representative-publications")
  setRepresentativePublications(
    @Param("id") id: string,
    @Body() dto: UpdateReviewerApplicationPublicationsDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.applications.setRepresentativePublications(id, dto, user);
  }

  @Put(":id/jel-codes")
  setJelCodes(
    @Param("id") id: string,
    @Body() dto: UpdateReviewerApplicationJelCodesDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.applications.setJelCodes(id, dto, user);
  }

  @Post(":id/cv/initiate-upload")
  initiateCvUpload(
    @Param("id") id: string,
    @Body() dto: InitiateReviewerCvUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.applications.initiateCvUpload(id, dto, user);
  }

  @Post(":id/cv/:documentId/finalize-upload")
  finalizeCvUpload(
    @Param("id") id: string,
    @Param("documentId") documentId: string,
    @Body() dto: FinalizeReviewerCvUploadDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.applications.finalizeCvUpload(id, documentId, dto, user);
  }

  @Get("mine/:id/cv/signed-url")
  getOwnCvSignedUrl(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.applications.getOwnCvSignedUrl(id, user);
  }

  @Post(":id/submit")
  submit(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.applications.submit(id, user);
  }

  @Post(":id/withdraw")
  withdraw(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.applications.withdraw(id, user);
  }

  @Post(":id/reopen")
  reopen(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.applications.reopen(id, user);
  }

  // ============================================================
  // Editorial endpoints
  // ============================================================

  @Get()
  @Permissions(PERMISSIONS.reviewersManage)
  listEditorial(
    @Query() query: ReviewerApplicationListDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.applications.listEditorial(query, user);
  }

  @Get("editorial/:id")
  @Permissions(PERMISSIONS.reviewersManage)
  getEditorial(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.applications.getEditorial(id, user);
  }

  @Get("editorial/:id/cv/signed-url")
  @Permissions(PERMISSIONS.reviewersManage)
  getEditorialCvSignedUrl(
    @Param("id") id: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.applications.getEditorialCvSignedUrl(id, user);
  }

  @Patch(":id/under-review")
  @Permissions(PERMISSIONS.reviewersManage)
  markUnderReview(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.applications.markUnderReview(id, user);
  }

  @Patch(":id/request-information")
  @Permissions(PERMISSIONS.reviewersManage)
  requestInformation(
    @Param("id") id: string,
    @Body() dto: ReviewerApplicationRequiredDecisionDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.applications.requestInformation(id, dto, user);
  }

  @Patch(":id/verification")
  @Permissions(PERMISSIONS.reviewersManage)
  updateVerification(
    @Param("id") id: string,
    @Body() dto: ReviewerApplicationVerificationDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.applications.updateVerification(id, dto, user);
  }

  @Patch(":id/approve")
  @Permissions(PERMISSIONS.reviewersManage)
  approve(
    @Param("id") id: string,
    @Body() dto: ReviewerApplicationDecisionDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.applications.approve(id, dto, user);
  }

  @Patch(":id/reject")
  @Permissions(PERMISSIONS.reviewersManage)
  reject(
    @Param("id") id: string,
    @Body() dto: ReviewerApplicationRequiredDecisionDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.applications.reject(id, dto, user);
  }
  @Patch(":id/journal")
  @Permissions(PERMISSIONS.reviewersManage)
  bindLegacyJournal(
    @Param("id") id: string,
    @Body() dto: BindLegacyReviewerJournalDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.applications.bindLegacyJournal(id, dto.journalId, user);
  }
}
