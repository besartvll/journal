import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(input: {
    userId?: string;
    action: string;
    entityType: string;
    entityId?: string;
    previousValues?: unknown;
    newValues?: unknown;
    requestId?: string;
    ipAddress?: string;
    userAgent?: string;
    sessionId?: string;
    activeRoleKey?: string | null;
    manuscriptId?: string;
    versionId?: string | null;
    reviewRoundId?: string | null;
    journalId?: string | null;
    metadata?: unknown;
  }) {
    const journalId =
      input.journalId ??
      (input.entityType === "Journal" ? input.entityId : undefined) ??
      (input.manuscriptId
        ? (
            await this.prisma.manuscript?.findUnique({
              where: { id: input.manuscriptId },
              select: { journalId: true },
            })
          )?.journalId
        : undefined);
    return this.prisma.auditLog.create({
      data: {
        userId: input.userId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        previousValues: input.previousValues as object,
        newValues: input.newValues as object,
        requestId: input.requestId,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        sessionId: input.sessionId,
        activeRoleKey: input.activeRoleKey,
        manuscriptId: input.manuscriptId,
        versionId: input.versionId,
        reviewRoundId: input.reviewRoundId,
        journalId,
        metadata: input.metadata as object,
      },
    });
  }
}
