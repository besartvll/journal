import { BadRequestException, Injectable } from "@nestjs/common";
import { PERMISSIONS, formatReviewerAssignmentId } from "@jms/shared";
import { PrismaService } from "../../prisma/prisma.service";
import { RequestUser } from "../../common/current-user.decorator";
import { AuditService } from "../audit/audit.service";
import { CommunicationsService } from "../communications/communications.service";
import { InviteReviewerDto, ReviewerResponseDto } from "./dto";

@Injectable()
export class ReviewerAssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly communications: CommunicationsService,
  ) {}

  async invite(dto: InviteReviewerDto, user: RequestUser) {
    const [version, reviewer] = await Promise.all([
      this.prisma.manuscriptVersion.findUniqueOrThrow({
        where: { id: dto.versionId },
        include: { manuscript: { include: { journal: true } } },
      }),
      this.prisma.reviewer.findUniqueOrThrow({ where: { id: dto.reviewerId } }),
    ]);
    if (reviewer.blacklisted || !reviewer.active)
      throw new BadRequestException("Reviewer is not available");
    const duplicate = await this.prisma.reviewerAssignment.findFirst({
      where: {
        versionId: dto.versionId,
        reviewerId: dto.reviewerId,
        active: true,
        status: { notIn: ["DECLINED", "CANCELLED", "COMPLETED"] },
      },
    });
    if (duplicate)
      throw new BadRequestException(
        "Reviewer already has an active assignment for this manuscript version",
      );

    const sequence =
      (await this.prisma.reviewerAssignment.count({
        where: { versionId: dto.versionId },
      })) + 1;
    const now = new Date();
    const assignment = await this.prisma.reviewerAssignment.create({
      data: {
        assignmentId: formatReviewerAssignmentId(version.versionId, sequence),
        manuscriptId: dto.manuscriptId,
        versionId: dto.versionId,
        reviewerId: dto.reviewerId,
        reviewerName: reviewer.name,
        handlingEditorId: user.sub,
        invitationSentAt: now,
        invitationResponseDueAt: new Date(
          now.getTime() +
            version.manuscript.journal.defaultInvitationResponseDays *
              86_400_000,
        ),
        reviewDueAt: new Date(
          now.getTime() +
            version.manuscript.journal.defaultReviewDays * 86_400_000,
        ),
        status: "INVITATION_SENT",
        notes: dto.notes,
      },
    });
    await this.prisma.manuscript.update({
      where: { id: dto.manuscriptId },
      data: { status: "REVIEWERS_INVITED" },
    });
    await this.communications.logSystemEmail({
      manuscriptId: dto.manuscriptId,
      versionId: dto.versionId,
      toEmail: reviewer.email,
      recipientType: "Reviewer",
      communicationType: "Reviewer Invitation",
      subject: `Reviewer Invitation - ${version.manuscript.manuscriptId}`,
      relatedReviewerAssignmentId: assignment.id,
      notes: `Please respond by ${assignment.invitationResponseDueAt?.toISOString().slice(0, 10)}.`,
    });
    await this.audit.log({
      userId: user.sub,
      action: "reviewer.invite",
      entityType: "ReviewerAssignment",
      entityId: assignment.id,
      newValues: { assignmentId: assignment.assignmentId },
    });
    return assignment;
  }

  async respond(id: string, dto: ReviewerResponseDto, user: RequestUser) {
    const assignment = await this.prisma.reviewerAssignment.update({
      where: { id },
      data: {
        invitationResponse: dto.response,
        invitationResponseAt: new Date(),
        conflictOfInterestDeclaration: dto.conflictOfInterestDeclaration,
        confidentialityAgreementAccepted: dto.response === "ACCEPTED",
        status: dto.response === "ACCEPTED" ? "REVIEW_IN_PROGRESS" : "DECLINED",
      },
    });
    await this.audit.log({
      userId: user.sub,
      action: "reviewer.response",
      entityType: "ReviewerAssignment",
      entityId: id,
      newValues: dto,
    });
    return assignment;
  }

  list(user: RequestUser) {
    const canSeeAll = user.permissions.includes(PERMISSIONS.manuscriptsReadAll);
    return this.prisma.reviewerAssignment.findMany({
      where: canSeeAll ? {} : { handlingEditorId: user.sub },
      include: { reviewer: true, manuscript: true, version: true },
      orderBy: { updatedAt: "desc" },
    });
  }
}
