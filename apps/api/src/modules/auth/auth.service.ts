import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { DefaultRole } from "@jms/shared";
import * as argon2 from "argon2";
import { nanoid } from "nanoid";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { RegisterDto, ResetPasswordDto } from "./dto";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    if (existing) throw new BadRequestException("Email is already registered");

    const authorRole = await this.prisma.role.findUnique({
      where: { name: "Author" },
    });
    const user = await this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase(),
        passwordHash: await this.hashPassword(dto.password),
        firstName: dto.firstName,
        lastName: dto.lastName,
        fullName: `${dto.firstName} ${dto.lastName}`,
        institution: dto.institution,
        country: dto.country,
        roles: authorRole ? { create: { roleId: authorRole.id } } : undefined,
        author: {
          create: {
            email: dto.email.toLowerCase(),
            firstName: dto.firstName,
            lastName: dto.lastName,
            fullName: `${dto.firstName} ${dto.lastName}`,
            institution: dto.institution,
            country: dto.country,
          },
        },
      },
      include: {
        roles: {
          include: {
            role: {
              include: { permissions: { include: { permission: true } } },
            },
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
    return this.issueTokens(user.id);
  }

  async login(input: { email: string; password: string }) {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email.toLowerCase() },
      include: {
        roles: {
          include: {
            role: {
              include: { permissions: { include: { permission: true } } },
            },
          },
        },
      },
    });
    if (!user || !user.active)
      throw new UnauthorizedException("Invalid credentials");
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
    return this.issueTokens(user.id);
  }

  async refresh(refreshToken?: string) {
    if (!refreshToken) throw new UnauthorizedException("Invalid session");
    const payload = await this.jwt.verifyAsync<{
      sub: string;
      sessionId: string;
    }>(refreshToken, {
      secret: process.env.JWT_REFRESH_SECRET,
    });
    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sessionId },
    });
    if (!session || session.revokedAt || session.expiresAt < new Date())
      throw new UnauthorizedException("Invalid session");
    const valid = await argon2
      .verify(session.refreshTokenHash, refreshToken)
      .catch(() => false);
    if (!valid) throw new UnauthorizedException("Invalid session");

    await this.prisma.userSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    return this.issueTokens(payload.sub);
  }

  async logout(refreshToken?: string) {
    if (!refreshToken) return { ok: true };
    const payload = await this.jwt.verifyAsync<{ sessionId: string }>(
      refreshToken,
      {
        secret: process.env.JWT_REFRESH_SECRET,
      },
    );
    await this.prisma.userSession.update({
      where: { id: payload.sessionId },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        roles: {
          include: {
            role: {
              include: { permissions: { include: { permission: true } } },
            },
          },
        },
      },
    });
    return this.serializeUser(user);
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
    if (user) {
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
    const payload = await this.jwt.verifyAsync<{ sub: string }>(dto.token, {
      secret: process.env.JWT_ACCESS_SECRET,
    });
    await this.prisma.user.update({
      where: { id: payload.sub },
      data: { passwordHash: await this.hashPassword(dto.password) },
    });
    await this.audit.log({
      userId: payload.sub,
      action: "auth.password_reset",
      entityType: "User",
      entityId: payload.sub,
    });
    return { ok: true };
  }

  private async issueTokens(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        roles: {
          include: {
            role: {
              include: { permissions: { include: { permission: true } } },
            },
          },
        },
      },
    });
    const serialized = this.serializeUser(user);
    const sessionId = nanoid();
    const accessToken = await this.jwt.signAsync(
      {
        sub: user.id,
        email: user.email,
        roles: serialized.roles,
        permissions: serialized.permissions,
      },
      {
        secret: process.env.JWT_ACCESS_SECRET,
        expiresIn: process.env.JWT_ACCESS_TTL ?? "15m",
      },
    );
    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, sessionId },
      {
        secret: process.env.JWT_REFRESH_SECRET,
        expiresIn: process.env.JWT_REFRESH_TTL ?? "30d",
      },
    );
    await this.prisma.userSession.create({
      data: {
        id: sessionId,
        userId: user.id,
        refreshTokenHash: await argon2.hash(refreshToken),
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });
    return {
      accessToken,
      refreshToken,
      expiresIn: process.env.JWT_ACCESS_TTL ?? "15m",
      redirectTo: serialized.redirectTo,
      user: serialized,
    };
  }

  private serializeUser(user: {
    id: string;
    email: string;
    fullName: string;
    active: boolean;
    emailVerifiedAt: Date | null;
    roles: Array<{
      journalId: string | null;
      role: {
        name: string;
        permissions: Array<{ permission: { key: string } }>;
      };
    }>;
  }) {
    const roles = user.roles.map((entry) => entry.role.name as DefaultRole);
    const permissions = [
      ...new Set(
        user.roles.flatMap((entry) =>
          entry.role.permissions.map((permission) => permission.permission.key),
        ),
      ),
    ];
    const primaryRole = this.pickPrimaryRole(roles);
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      active: user.active,
      emailVerified: Boolean(user.emailVerifiedAt),
      roles,
      primaryRole,
      journalIds: [
        ...new Set(
          user.roles
            .map((entry) => entry.journalId)
            .filter((journalId): journalId is string => Boolean(journalId)),
        ),
      ],
      permissions,
      redirectTo: this.redirectForRole(primaryRole),
    };
  }

  private pickPrimaryRole(roles: DefaultRole[]) {
    const priority: DefaultRole[] = [
      "System Administrator",
      "Editor-in-Chief",
      "Managing Editor",
      "Handling Editor",
      "Section Editor",
      "Editorial Board Member",
      "Reviewer",
      "Author",
      "Production Editor",
      "Read-only Auditor",
    ];
    return priority.find((role) => roles.includes(role)) ?? null;
  }

  private redirectForRole(role: DefaultRole | null) {
    switch (role) {
      case "System Administrator":
        return "/admin/dashboard";
      case "Editor-in-Chief":
      case "Managing Editor":
        return "/editor/dashboard";
      case "Handling Editor":
        return "/handling-editor/dashboard";
      case "Section Editor":
        return "/section-editor/dashboard";
      case "Editorial Board Member":
        return "/editorial-board/dashboard";
      case "Reviewer":
        return "/reviewer/dashboard";
      case "Author":
        return "/author/dashboard";
      case "Production Editor":
        return "/production/dashboard";
      case "Read-only Auditor":
        return "/audit/dashboard";
      default:
        return "/access-pending";
    }
  }

  private hashPassword(password: string) {
    return argon2.hash(`${password}${process.env.PASSWORD_PEPPER ?? ""}`);
  }
}
