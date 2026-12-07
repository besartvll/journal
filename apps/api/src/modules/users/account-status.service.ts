import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { CommunicationsService } from "../communications/communications.service";
import {
  ManuallyVerifyEmailDto,
  UpdateAccountStatusDto,
} from "./account-status.dto";
import { buildAccountStatusEmail } from "./account-status-email";

@Injectable()
export class AccountStatusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly communications: CommunicationsService,
  ) {}

  async manuallyVerifyEmail(
    userId: string,
    dto: ManuallyVerifyEmailDto,
    actor: RequestUser,
  ) {
    if (
      actor.activeRoleKey !== "SYSTEM_ADMINISTRATOR" ||
      actor.activeJournalId != null
    ) {
      throw new ForbiddenException(
        "The global System Administrator workspace is required.",
      );
    }
    const reason = typeof dto.reason === "string" ? dto.reason.trim() : "";
    if (
      userId === actor.sub ||
      dto.ownershipConfirmedAfterResend !== true ||
      reason.length < 5 ||
      reason.length > 1000
    ) {
      throw new BadRequestException(
        "Verify only another user's address after resend has failed and you have independently confirmed ownership. Document how you confirmed it.",
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findFirst({
        where: { id: userId, deletedAt: null },
        select: { email: true, active: true, emailVerifiedAt: true },
      });
      if (!target) throw new NotFoundException("User account not found.");
      if (!target.active)
        throw new BadRequestException("The user account is inactive.");
      if (target.email !== dto.email)
        throw new ConflictException("Email address changed. Reload and retry.");
      if (target.emailVerifiedAt)
        return { emailVerifiedAt: target.emailVerifiedAt, changed: false };

      const emailVerifiedAt = new Date();
      const claimed = await tx.user.updateMany({
        where: {
          id: userId,
          email: target.email,
          active: true,
          deletedAt: null,
          emailVerifiedAt: null,
        },
        data: { emailVerifiedAt },
      });
      if (claimed.count !== 1)
        throw new ConflictException("Account changed. Reload and retry.");

      await tx.emailVerificationToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: emailVerifiedAt },
      });
      await tx.auditLog.create({
        data: {
          userId: actor.sub,
          sessionId: actor.sessionId,
          activeRoleKey: actor.activeRoleKey,
          action: "auth.email_verified_manually",
          entityType: "User",
          entityId: userId,
          previousValues: { emailVerifiedAt: null },
          newValues: { emailVerifiedAt: emailVerifiedAt.toISOString() },
          metadata: { reason, ownershipConfirmedAfterResend: true },
        },
      });
      return { emailVerifiedAt, changed: true };
    });
  }

  async update(
    userId: string,
    dto: UpdateAccountStatusDto,
    actor: RequestUser,
  ) {
    if (actor.activeRoleKey !== "SYSTEM_ADMINISTRATOR") {
      throw new ForbiddenException(
        "The active System Administrator workspace is required.",
      );
    }
    if (
      typeof dto.active !== "boolean" ||
      !dto.reason ||
      dto.reason.trim().length < 5
    ) {
      throw new BadRequestException(
        "A status and an administrative reason of at least five characters are required.",
      );
    }
    if (userId === actor.sub)
      throw new BadRequestException(
        "You cannot change your own account status.",
      );
    const eventId = randomUUID();
    const result = await this.prisma.$transaction(
      async (tx) => {
        const target = await tx.user.findFirst({
          where: { id: userId, deletedAt: null },
          select: {
            id: true,
            email: true,
            fullName: true,
            active: true,
            roles: {
              where: {
                active: true,
                role: { key: "SYSTEM_ADMINISTRATOR", active: true },
              },
              select: { id: true },
            },
          },
        });
        if (!target) throw new NotFoundException("User account not found.");
        if (!dto.active && target.roles.length) {
          throw new BadRequestException(
            "System Administrator accounts cannot be deactivated through this action.",
          );
        }
        if (target.active === dto.active) return { changed: false, target };
        const changed = await tx.user.updateMany({
          where: { id: userId, active: target.active, deletedAt: null },
          data: { active: dto.active },
        });
        if (changed.count !== 1)
          throw new ConflictException("Account changed. Reload and retry.");
        if (!dto.active)
          await tx.userSession.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        await tx.auditLog.create({
          data: {
            userId: actor.sub,
            sessionId: actor.sessionId,
            activeRoleKey: actor.activeRoleKey,
            action: "user.account_status_changed",
            entityType: "User",
            entityId: userId,
            previousValues: { active: target.active },
            newValues: { active: dto.active },
            metadata: { reason: dto.reason.trim(), eventId },
          },
        });
        return { changed: true, target };
      },
      { isolationLevel: "Serializable" },
    );

    let notificationQueued = false;
    if (result.changed) {
      try {
        await this.communications.sendJournalEmail({
          ...buildAccountStatusEmail(dto.active),
          toEmail: result.target.email,
          recipientType: "User",
          recipientName: result.target.fullName,
          idempotencyKey: `account-status:${eventId}`,
        });
        notificationQueued = true;
      } catch {
        console.warn(
          "Account status saved, but its notification could not be queued.",
        );
      }
    }
    return {
      id: userId,
      active: dto.active,
      changed: result.changed,
      notificationQueued,
    };
  }
}
