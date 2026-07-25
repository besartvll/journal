import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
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
        include: {
          manuscript: {
            include: {
              journal: true,
              authors: {
                include: {
                  author: {
                    select: { userId: true, email: true },
                  },
                },
              },
            },
          },
        },
      }),
      this.prisma.reviewer.findUniqueOrThrow({ where: { id: dto.reviewerId } }),
    ]);
    if (version.manuscriptId !== dto.manuscriptId) {
      throw new BadRequestException("Version does not belong to manuscript");
    }
    const canManageAll = user.permissions.includes(
      PERMISSIONS.manuscriptsReadAll,
    );
    const journalAllowed =
      user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
      !user.journalIds.length ||
      user.journalIds.includes(version.manuscript.journalId);
    if (!journalAllowed) {
      throw new NotFoundException("Manuscript not found");
    }
    const assignedEditor = await this.prisma.editorAssignment.findFirst({
      where: {
        manuscriptId: dto.manuscriptId,
        editorId: user.sub,
        active: true,
      },
      select: { id: true },
    });
    if (!canManageAll && !assignedEditor) {
      throw new NotFoundException("Manuscript not found");
    }
    if (reviewer.blacklisted || !reviewer.active)
      throw new BadRequestException("Reviewer is not available");
    const reviewerIsAuthor =
      (Boolean(reviewer.userId) &&
        reviewer.userId === version.manuscript.createdById) ||
      version.manuscript.authors.some(
        ({ author }) =>
          (Boolean(reviewer.userId) && author.userId === reviewer.userId) ||
          author.email.toLowerCase() === reviewer.email.toLowerCase(),
      );
    if (reviewerIsAuthor) {
      throw new BadRequestException(
        "Reviewer cannot review a manuscript they authored",
      );
    }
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
    const existing = await this.prisma.reviewerAssignment.findFirst({
      where: {
        id,
        active: true,
        reviewer: { userId: user.sub, active: true },
      },
    });
    if (!existing) throw new NotFoundException("Assignment not found");
    if (!["INVITATION_PENDING", "INVITATION_SENT"].includes(existing.status)) {
      throw new ConflictException("Invitation has already been answered");
    }
    if (dto.response === "ACCEPTED" && !dto.confidentialityAgreementAccepted) {
      throw new BadRequestException("Confidentiality terms must be accepted");
    }
    if (dto.response === "DECLINED" && !dto.declineReason?.trim()) {
      throw new BadRequestException("A decline reason is required");
    }
    const assignment = await this.prisma.reviewerAssignment.update({
      where: { id },
      data: {
        invitationResponse: dto.response,
        invitationResponseAt: new Date(),
        conflictOfInterestDeclaration: dto.conflictOfInterestDeclaration,
        confidentialityAgreementAccepted:
          dto.response === "ACCEPTED" && dto.confidentialityAgreementAccepted,
        notes:
          dto.response === "DECLINED"
            ? dto.declineReason?.trim()
            : existing.notes,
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
      where: canSeeAll
        ? user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
          !user.journalIds.length
          ? {}
          : { manuscript: { journalId: { in: user.journalIds } } }
        : {
            OR: [
              { handlingEditorId: user.sub },
              { reviewer: { userId: user.sub } },
            ],
          },
      include: {
        reviewer: { select: { id: true, userId: true, name: true } },
        manuscript: {
          select: {
            id: true,
            manuscriptId: true,
            title: true,
            status: true,
            journal: { select: { reviewModel: true } },
          },
        },
        version: {
          select: { id: true, versionId: true, versionNumber: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    });
  }
}
