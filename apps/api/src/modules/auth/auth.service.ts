import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { JwtService } from "@nestjs/jwt";
import { getDefaultWorkspaceRoute, isRoleKey, ROLE_KEYS } from "@jms/shared";
import * as argon2 from "argon2";
import { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { CommunicationsService } from "../communications/communications.service";
import { RegisterDto, ResetPasswordDto } from "./dto";

const ACTIVE_ROLE_INCLUDE = {
  roles: {
    where: { active: true, role: { active: true } },
    include: {
      role: {
        include: { permissions: { include: { permission: true } } },
      },
    },
  },
} as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly communications: CommunicationsService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user
      .findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
      })
      .catch((error) => this.handleDatabaseError(error));
    if (existing) throw new BadRequestException("Email is already registered");

    const authorRole = await this.prisma.role.findFirst({
      where: { key: ROLE_KEYS.author, active: true },
    });
    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash: await this.hashPassword(dto.password),
        firstName: dto.firstName,
        lastName: dto.lastName,
        fullName: `${dto.firstName} ${dto.lastName}`,
        institution: dto.institution,
        country: dto.country,
        roles: authorRole
          ? {
              create: {
                roleId: authorRole.id,
                active: true,
                primary: true,
              },
            }
          : undefined,
        author: {
          create: {
            email,
            firstName: dto.firstName,
            lastName: dto.lastName,
            fullName: `${dto.firstName} ${dto.lastName}`,
            institution: dto.institution,
            country: dto.country,
          },
        },
      },
    });
    await this.audit.log({
      userId: user.id,
      action: "user.register",
      entityType: "User",
      entityId: user.id,
    });
    return this.issueTokens(user.id, true);
  }

  async login(input: {
    email: string;
    password: string;
    rememberMe?: boolean;
  }) {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user
      .findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
      })
      .catch((error) => this.handleDatabaseError(error));
    if (!user) throw new UnauthorizedException("Invalid credentials");
    if (!user.active || user.deletedAt)
      throw new ForbiddenException("Account is inactive");
    if (!user.emailVerifiedAt)
      throw new ForbiddenException("Email address is not verified");
    if (user.lockedUntil && user.lockedUntil > new Date())
      throw new UnauthorizedException("Account is temporarily locked");

    const valid = await argon2
      .verify(
        user.passwordHash,
        `${input.password}${process.env.PASSWORD_PEPPER ?? ""}`,
      )
      .catch(() => false);
    if (!valid) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: { increment: 1 },
          lockedUntil:
            user.failedLoginCount >= 4
              ? new Date(Date.now() + 15 * 60 * 1000)
              : undefined,
        },
      });
      await this.audit.log({
        userId: user.id,
        action: "auth.failed_login",
        entityType: "User",
        entityId: user.id,
      });
      throw new UnauthorizedException("Invalid credentials");
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null },
    });
    await this.audit.log({
      userId: user.id,
      action: "auth.login",
      entityType: "User",
      entityId: user.id,
    });
    return this.issueTokens(user.id, Boolean(input.rememberMe));
  }

  async refresh(refreshToken?: string) {
    if (!refreshToken) throw new UnauthorizedException("Invalid session");
    const payload = await this.verifyRefreshToken(refreshToken);
    const session = await this.prisma.userSession
      .findUnique({
        where: { id: payload.sessionId },
        include: { user: { select: { active: true, deletedAt: true } } },
      })
      .catch((error) => this.handleDatabaseError(error));
    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt ||
      session.expiresAt < new Date() ||
      !session.user.active ||
      session.user.deletedAt
    ) {
      throw new UnauthorizedException("Invalid session");
    }
    const valid = await argon2
      .verify(session.refreshTokenHash, refreshToken)
      .catch(() => false);
    if (!valid) throw new UnauthorizedException("Invalid session");

    await this.prisma.userSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    return this.issueTokens(
      payload.sub,
      Boolean(payload.rememberMe),
      session.activeRoleKey,
    );
  }

  async logout(refreshToken?: string) {
    if (!refreshToken) return { ok: true };
    const payload = await this.verifyRefreshToken(refreshToken).catch(
      () => undefined,
    );
    if (!payload) return { ok: true };
    await this.prisma.userSession.updateMany({
      where: { id: payload.sessionId, userId: payload.sub, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  async logoutAll(userId: string) {
    await this.prisma.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.log({
      userId,
      action: "auth.logout_all",
      entityType: "User",
      entityId: userId,
    });
    return { ok: true };
  }

  async me(userId: string, activeRoleKey?: string | null) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: ACTIVE_ROLE_INCLUDE,
    });
    return this.serializeUser(user, activeRoleKey);
  }

  async switchWorkspace(user: RequestUser, roleKey: string) {
    if (!isRoleKey(roleKey)) {
      throw new ForbiddenException("Workspace role is not assigned");
    }
    const assignment = await this.prisma.userRole.findFirst({
      where: {
        userId: user.sub,
        active: true,
        role: { key: roleKey, active: true },
      },
    });
    if (!assignment) {
      throw new ForbiddenException("Workspace role is not assigned");
    }
    await this.prisma.userSession.updateMany({
      where: {
        id: user.sessionId,
        userId: user.sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { activeRoleKey: roleKey },
    });
    await this.audit.log({
      userId: user.sub,
      action: "auth.workspace_switch",
      entityType: "UserSession",
      entityId: user.sessionId,
      newValues: { roleKey },
    });
    return this.me(user.sub, roleKey);
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
    if (user) {
      const token = randomBytes(32).toString("hex");
      const tokenHash = hashResetToken(token);
      const reset = await this.prisma.$transaction(async (tx) => {
        await tx.passwordResetToken.updateMany({
          where: {
            userId: user.id,
            purpose: "PASSWORD_RESET",
            usedAt: null,
          },
          data: { usedAt: new Date() },
        });
        return tx.passwordResetToken.create({
          data: {
            userId: user.id,
            tokenHash,
            purpose: "PASSWORD_RESET",
            expiresAt: new Date(Date.now() + this.passwordResetTtlMs()),
          },
        });
      });
      const resetUrl = `${process.env.WEB_APP_URL ?? process.env.FRONTEND_URL ?? "http://localhost:3000"}/reset-password?token=${encodeURIComponent(token)}`;
      await this.communications.logSystemEmail({
        toEmail: user.email,
        recipientType: "User",
        communicationType: "Password Reset",
        subject: "Reset your journal account password",
        notes: `Use this link within 30 minutes to reset your password: ${resetUrl}`,
        idempotencyKey: `password-reset:${reset.id}`,
      });
      await this.audit.log({
        userId: user.id,
        action: "auth.password_reset_requested",
        entityType: "User",
        entityId: user.id,
      });
    }
    return { ok: true };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = hashResetToken(dto.token);
    const passwordHash = await this.hashPassword(dto.password);
    const userId = await this.prisma.$transaction(async (tx) => {
      const token = await tx.passwordResetToken.findUnique({
        where: { tokenHash },
      });
      if (
        !token ||
        token.purpose !== "PASSWORD_RESET" ||
        token.usedAt ||
        token.expiresAt <= new Date()
      ) {
        throw new UnauthorizedException(
          "Password reset token is invalid or expired",
        );
      }
      const claimed = await tx.passwordResetToken.updateMany({
        where: {
          id: token.id,
          purpose: "PASSWORD_RESET",
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new UnauthorizedException(
          "Password reset token is invalid or expired",
        );
      }
      await tx.user.update({
        where: { id: token.userId },
        data: { passwordHash },
      });
      await tx.userSession.updateMany({
        where: { userId: token.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return token.userId;
    });
    await this.audit.log({
      userId,
      action: "auth.password_reset",
      entityType: "User",
      entityId: userId,
    });
    return { ok: true };
  }

  private async issueTokens(
    userId: string,
    rememberMe: boolean,
    requestedRoleKey?: string | null,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: ACTIVE_ROLE_INCLUDE,
    });
    if (!user.active || user.deletedAt)
      throw new UnauthorizedException("Account is inactive");

    const serialized = this.serializeUser(user, requestedRoleKey);
    const sessionId = randomUUID();
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email, sessionId },
      {
        secret: process.env.JWT_ACCESS_SECRET,
        expiresIn: this.accessTokenTtl(),
      },
    );
    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, sessionId, rememberMe },
      {
        secret: process.env.JWT_REFRESH_SECRET,
        expiresIn: this.refreshTokenTtl(),
      },
    );
    await this.prisma.userSession.create({
      data: {
        id: sessionId,
        userId: user.id,
        activeRoleKey: serialized.activeRoleKey,
        refreshTokenHash: await argon2.hash(refreshToken),
        expiresAt: new Date(Date.now() + this.refreshTokenTtlMs()),
      },
    });
    return {
      accessToken,
      refreshToken,
      rememberMe,
      expiresIn: this.accessTokenTtl(),
      redirectTo: serialized.redirectTo,
      user: serialized,
    };
  }

  private serializeUser(
    user: {
      id: string;
      email: string;
      fullName: string;
      firstName: string;
      lastName: string;
      active: boolean;
      deletedAt: Date | null;
      emailVerifiedAt: Date | null;
      roles: Array<{
        journalId: string | null;
        active: boolean;
        primary: boolean;
        role: {
          key: string;
          name: string;
          active: boolean;
          permissions: Array<{ permission: { key: string } }>;
        };
      }>;
    },
    requestedRoleKey?: string | null,
  ) {
    const roles = user.roles
      .filter((entry) => entry.active && entry.role.active)
      .map((entry) => ({
        key: entry.role.key,
        name: entry.role.name,
        active: true,
        primary: entry.primary,
        journalId: entry.journalId,
      }));
    const requestedRole = roles.find(
      (role) => role.key === requestedRoleKey,
    )?.key;
    const activeRoleKey =
      requestedRole ??
      roles.find((role) => role.primary)?.key ??
      roles[0]?.key ??
      null;
    const activeAssignment = user.roles.find(
      (entry) =>
        entry.active && entry.role.active && entry.role.key === activeRoleKey,
    );
    const permissions = [
      ...new Set(
        (activeAssignment?.role.permissions ?? []).map(
          ({ permission }) => permission.key,
        ),
      ),
    ];
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      fullName: user.fullName,
      active: user.active && !user.deletedAt,
      emailVerified: Boolean(user.emailVerifiedAt),
      roles,
      primaryRoleKey: roles.find((role) => role.primary)?.key ?? null,
      activeRoleKey,
      journalIds: activeAssignment?.journalId
        ? [activeAssignment.journalId]
        : [],
      permissions,
      redirectTo: getDefaultWorkspaceRoute({ roles, activeRoleKey }),
    };
  }

  private hashPassword(password: string) {
    return argon2.hash(`${password}${process.env.PASSWORD_PEPPER ?? ""}`);
  }

  private accessTokenTtl() {
    return (
      process.env.JWT_ACCESS_EXPIRES_IN ?? process.env.JWT_ACCESS_TTL ?? "15m"
    );
  }

  private refreshTokenTtl() {
    return (
      process.env.JWT_REFRESH_EXPIRES_IN ?? process.env.JWT_REFRESH_TTL ?? "7d"
    );
  }

  private refreshTokenTtlMs() {
    return durationMs(this.refreshTokenTtl()) ?? 7 * 24 * 60 * 60 * 1000;
  }

  private passwordResetTtlMs() {
    return (
      durationMs(process.env.PASSWORD_RESET_TTL ?? "30m") ?? 30 * 60 * 1000
    );
  }

  private async verifyRefreshToken(refreshToken: string) {
    try {
      return await this.jwt.verifyAsync<{
        sub: string;
        sessionId: string;
        rememberMe?: boolean;
      }>(refreshToken, {
        secret: process.env.JWT_REFRESH_SECRET,
      });
    } catch {
      throw new UnauthorizedException("Invalid session");
    }
  }

  private handleDatabaseError(error: unknown): never {
    const code =
      error && typeof error === "object" && "code" in error
        ? String(error.code)
        : "";
    const message =
      error && typeof error === "object" && "message" in error
        ? String(error.message)
        : "";
    if (
      ["P1000", "P1001", "P1002"].includes(code) ||
      message.includes("Can't reach database server") ||
      message.includes("Authentication failed against database server")
    ) {
      throw new ServiceUnavailableException(
        "Database connection could not be established",
      );
    }
    throw error;
  }
}

function hashResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function durationMs(value: string) {
  const match = value.trim().match(/^(\d+)([smhd])$/);
  if (!match) return undefined;
  const amount = Number(match[1]);
  const unit = match[2];
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return amount * multipliers[unit as keyof typeof multipliers];
}
