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
import { UpdateAccountStatusDto } from "./account-status.dto";
import { buildAccountStatusEmail } from "./account-status-email";

@Injectable()
export class AccountStatusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly communications: CommunicationsService,
  ) {}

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
