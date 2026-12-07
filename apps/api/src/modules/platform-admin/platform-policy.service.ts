import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma } from "@jms/database";
import { PrismaService } from "../../prisma/prisma.service";
import { bounded } from "./platform-health.service";

export const LOGIN_POLICY_KEY = "security.loginPolicy";
export const MAINTENANCE_KEY = "maintenance.mode";
export const DEFAULT_LOGIN_POLICY = { maxAttempts: 5, lockMinutes: 15 };

@Injectable()
export class PlatformPolicyService {
  constructor(private readonly prisma: PrismaService) {}

  async loginPolicy() {
    const setting = await bounded(
      this.prisma.systemSetting.findUnique({
        where: { key: LOGIN_POLICY_KEY, secret: false },
      }),
    );
    const value = setting?.value as
      Partial<typeof DEFAULT_LOGIN_POLICY> | undefined;
    const maxAttempts = value?.maxAttempts;
    const lockMinutes = value?.lockMinutes;
    return {
      maxAttempts:
        typeof maxAttempts === "number" &&
        Number.isInteger(maxAttempts) &&
        maxAttempts >= 3 &&
        maxAttempts <= 20
          ? maxAttempts
          : DEFAULT_LOGIN_POLICY.maxAttempts,
      lockMinutes:
        typeof lockMinutes === "number" &&
        Number.isInteger(lockMinutes) &&
        lockMinutes >= 1 &&
        lockMinutes <= 1440
          ? lockMinutes
          : DEFAULT_LOGIN_POLICY.lockMinutes,
    };
  }

  async failedLogin(userId: string) {
    const policy = await this.loginPolicy();
    // Serialize attempts per account. Increment + lock + audit commit together.
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      const now = new Date();
      if (user.lockedUntil && user.lockedUntil > now) return;
      const count = user.lockedUntil ? 1 : user.failedLoginCount + 1;
      const lockedUntil =
        count >= policy.maxAttempts
          ? new Date(now.getTime() + policy.lockMinutes * 60_000)
          : null;
      await tx.user.update({
        where: { id: userId },
        data: { failedLoginCount: count, lockedUntil },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: "auth.failed_login",
          entityType: "User",
          entityId: userId,
        },
      });
      if (lockedUntil)
        await tx.auditLog.create({
          data: {
            userId,
            action: "auth.account_locked",
            entityType: "User",
            entityId: userId,
          },
        });
    });
  }

  async maintenance() {
    const setting = await bounded(
      this.prisma.systemSetting.findUnique({
        where: { key: MAINTENANCE_KEY, secret: false },
      }),
    );
    const value = setting?.value as
      { enabled?: unknown; message?: unknown } | undefined;
    return {
      enabled: value?.enabled === true,
      message:
        typeof value?.message === "string"
          ? value.message.slice(0, 500)
          : "The platform is temporarily under maintenance. Please try again later.",
    };
  }

  async save(
    key: string,
    value: Prisma.InputJsonObject,
    actorId: string,
    action: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const previous = await tx.systemSetting.findUnique({ where: { key } });
      if (previous?.secret)
        throw new BadRequestException("Cannot overwrite a secret setting");
      await tx.systemSetting.upsert({
        where: { key },
        create: { key, value, secret: false },
        update: { value },
      });
      await tx.auditLog.create({
        data: {
          userId: actorId,
          action,
          entityType: "SystemSetting",
          entityId: key,
          newValues: value,
        },
      });
      return value;
    });
  }
}
