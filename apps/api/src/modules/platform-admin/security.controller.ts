import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import { Type } from "class-transformer";
import { PASSWORD_POLICY } from "@jms/shared";
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from "class-validator";
import { ConfirmActionDto } from "../../common/confirm-action.dto";
export { ConfirmActionDto } from "../../common/confirm-action.dto";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { SystemAdministratorGuard } from "./platform-admin.guards";
import {
  LOGIN_POLICY_KEY,
  PlatformPolicyService,
} from "./platform-policy.service";

export class LoginPolicyDto {
  @IsInt() @Min(3) @Max(20) maxAttempts!: number;
  @IsInt() @Min(1) @Max(1440) lockMinutes!: number;
}
export const SECURITY_ACTIONS = [
  "auth.failed_login",
  "auth.account_locked",
  "auth.account_unlocked",
  "auth.password_changed",
  "auth.password_reset",
  "security.session_revoked",
  "security.user_sessions_revoked",
  "security.login_policy_updated",
  "journal.managing_editor.assign",
  "journal.managing_editor.replace",
  "journal.editor_in_chief.assign",
  "journal.editor_in_chief.replace",
  "journal.handling_editor.assign",
  "journal.production_editor.assign",
  "journal.editorial_staff.remove",
  "maintenance.updated",
  "maintenance.publication_retry_requested",
  "integrations.task.retry",
];
export class SecurityQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) page = 1;
  @IsOptional() @IsIn(SECURITY_ACTIONS) action?: string;
  @IsOptional() @IsUUID() userId?: string;
}

@Controller("settings/system/security")
@UseGuards(SystemAdministratorGuard)
export class SecurityController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: PlatformPolicyService,
  ) {}

  @Get()
  async overview() {
    return {
      loginPolicy: await this.policy.loginPolicy(),
      passwordPolicy: { ...PASSWORD_POLICY, configurable: false },
      sessionPolicy: {
        accessTtl:
          process.env.JWT_ACCESS_EXPIRES_IN ??
          process.env.JWT_ACCESS_TTL ??
          "15m",
        refreshTtl:
          process.env.JWT_REFRESH_EXPIRES_IN ??
          process.env.JWT_REFRESH_TTL ??
          "7d",
        source: "environment",
        restartRequired: true,
        appliesTo:
          "New tokens and sessions; existing sessions retain their expiry. Revocation takes effect immediately.",
        lastActivityTracked: false,
      },
    };
  }

  @Put("login-policy")
  updatePolicy(@Body() dto: LoginPolicyDto, @CurrentUser() user: RequestUser) {
    return this.policy.save(
      LOGIN_POLICY_KEY,
      { ...dto },
      user.sub,
      "security.login_policy_updated",
    );
  }

  @Get("sessions")
  async sessions(@Query() query: SecurityQueryDto) {
    const where = {
      revokedAt: null,
      expiresAt: { gt: new Date() },
      user: { active: true, deletedAt: null },
      ...(query.userId ? { userId: query.userId } : {}),
    };
    const [records, total] = await this.prisma.$transaction([
      this.prisma.userSession.findMany({
        where,
        select: {
          id: true,
          userId: true,
          createdAt: true,
          expiresAt: true,
          activeRoleKey: true,
          user: { select: { email: true, fullName: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * 20,
        take: 20,
      }),
      this.prisma.userSession.count({ where }),
    ]);
    return { records, total, page: query.page, pageSize: 20 };
  }

  @Post("sessions/:id/revoke")
  revoke(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() _dto: ConfirmActionDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.revokeMatching(
      { id },
      user.sub,
      "security.session_revoked",
      id,
    );
  }

  @Post("users/:id/revoke-sessions")
  revokeAll(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() _dto: ConfirmActionDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.revokeMatching(
      { userId: id },
      user.sub,
      "security.user_sessions_revoked",
      id,
    );
  }

  private revokeMatching(
    filter: { id?: string; userId?: string },
    actor: string,
    action: string,
    entityId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.userSession.updateMany({
        where: { ...filter, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          userId: actor,
          action,
          entityType: filter.id ? "UserSession" : "User",
          entityId,
          newValues: { count: result.count },
        },
      });
      return result;
    });
  }

  @Get("locked-accounts")
  async locked(@Query() query: SecurityQueryDto) {
    const where = { lockedUntil: { gt: new Date() }, deletedAt: null };
    const [records, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          fullName: true,
          lockedUntil: true,
          failedLoginCount: true,
        },
        orderBy: [{ lockedUntil: "desc" }, { id: "asc" }],
        take: 20,
        skip: (query.page - 1) * 20,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { records, total, page: query.page, pageSize: 20 };
  }

  @Post("users/:id/unlock")
  unlock(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() _dto: ConfirmActionDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { failedLoginCount: 0, lockedUntil: null },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          userId: user.sub,
          action: "auth.account_unlocked",
          entityType: "User",
          entityId: id,
        },
      });
      return { ok: true };
    });
  }

  @Get("history")
  async history(@Query() query: SecurityQueryDto) {
    const where = {
      action: query.action ?? { in: SECURITY_ACTIONS },
      ...(query.userId
        ? { OR: [{ userId: query.userId }, { entityId: query.userId }] }
        : {}),
    };
    const [records, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          createdAt: true,
          user: { select: { email: true, fullName: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 20,
        skip: (query.page - 1) * 20,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { records, total, page: query.page, pageSize: 20 };
  }
}
