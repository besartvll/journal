import { Optional } from "@nestjs/common";
import { PlatformPolicyService } from "../platform-admin/platform-policy.service";
import { IntegrationSettingsService } from "../integrations/integration-settings.service";
import { OrcidGrantsService } from "../integrations/orcid-grants.service";
import { buildAccountSecurityEmail } from "../communications/account-security-email";
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { JwtService } from "@nestjs/jwt";
import {
  getDefaultWorkspaceRoute,
  isRoleKey,
  normalizeOrcid,
  ROLE_KEYS,
} from "@jms/shared";
import * as argon2 from "argon2";
import { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { CommunicationsService } from "../communications/communications.service";
import {
  COMMUNICATION_TYPES,
  EMAIL_CATEGORIES,
  SENDER_IDENTITIES,
} from "../communications/email-classification";
import { ChangePasswordDto, RegisterDto, ResetPasswordDto } from "./dto";

const ACTIVE_ROLE_INCLUDE = {
  roles: {
    where: {
      active: true,
      role: { active: true },
      OR: [
        { journalId: { not: null } },
        { role: { key: { not: ROLE_KEYS.reviewer } } },
      ],
    },
    include: {
      role: {
        include: { permissions: { include: { permission: true } } },
      },
    },
  },
} satisfies import("@prisma/client").Prisma.UserInclude;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly communications: CommunicationsService,
    @Optional()
    private readonly integrationSettings?: IntegrationSettingsService,
    @Optional() private readonly orcidGrants?: OrcidGrantsService,
    @Optional() private readonly platformPolicy?: PlatformPolicyService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();

    const existing = await this.prisma.user
      .findFirst({
        where: {
          email: {
            equals: email,
            mode: "insensitive",
          },
        },
      })
      .catch((error) => this.handleDatabaseError(error));

    if (existing) {
      throw new BadRequestException("Email is already registered");
    }

    const registeredUserRole = await this.prisma.role.findFirst({
      where: {
        key: ROLE_KEYS.registeredUser,
        active: true,
      },
    });

    if (!registeredUserRole) {
      throw new ServiceUnavailableException(
        "Registered user role is not configured",
      );
    }

    const firstName = dto.firstName.trim();
    const lastName = dto.lastName.trim();
    const fullName = `${firstName} ${lastName}`.trim();
    const passwordHash = await this.hashPassword(dto.password);

    const termsAcceptedAt = new Date();
    const termsVersion = "1.0";
    const privacyVersion = "1.0";

    const verificationToken = randomBytes(32).toString("hex");
    const verificationTokenHash = hashEmailVerificationToken(verificationToken);

    const user = await this.prisma.$transaction(async (tx) => {
      return tx.user.create({
        data: {
          email,
          passwordHash,
          firstName,
          lastName,
          fullName,
          institution: dto.institution?.trim() || null,
          country: dto.country?.trim() || null,

          termsAcceptedAt,
          termsVersion,
          privacyAcceptedAt: termsAcceptedAt,
          privacyVersion,

          roles: {
            create: {
              roleId: registeredUserRole.id,
              active: true,
              primary: true,
            },
          },

          author: {
            create: {
              email,
              firstName,
              lastName,
              fullName,
              institution: dto.institution?.trim() || null,
              country: dto.country?.trim() || null,
            },
          },

          emailVerificationTokens: {
            create: {
              tokenHash: verificationTokenHash,
              expiresAt: new Date(Date.now() + this.emailVerificationTtlMs()),
            },
          },
        },
      });
    });

    const verificationUrl =
      `${this.webAppUrl()}/verify-email?token=` +
      encodeURIComponent(verificationToken);

    await this.communications.sendJournalEmail({
      category: EMAIL_CATEGORIES.account,
      type: COMMUNICATION_TYPES.emailVerification,
      senderIdentity: SENDER_IDENTITIES.system,

      toEmail: user.email,
      recipientType: "User",
      recipientName: user.fullName,

      subject: "Verify your email address - ILIRIAS Management System",
      title: "Verify your email address",

      intro:
        "Thank you for creating an account with ILIRIAS Management System.",

      paragraphs: [
        "To complete your registration and activate your account, please verify your email address by clicking the button below.",
        "This verification link will remain valid for 24 hours.",
      ],

      action: {
        label: "Verify Email Address",
        url: verificationUrl,
      },

      noticeTitle: "Security notice",
      notice:
        "If you did not create this account, you may safely ignore this email. Please do not forward this message or share the verification link with others.",

      signOff: "SYSTEM",

      idempotencyKey: `email-verification:${user.id}:${verificationTokenHash}`,
    });

    await this.audit.log({
      userId: user.id,
      action: "user.register",
      entityType: "User",
      entityId: user.id,
    });

    await this.audit.log({
      userId: user.id,
      action: "auth.email_verification_requested",
      entityType: "User",
      entityId: user.id,
    });

    return {
      ok: true,
      email: user.email,
      verificationRequired: true,
    };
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
    if (!user) {
      await this.audit.log({ action: "auth.failed_login", entityType: "User" });
      throw new UnauthorizedException("Invalid credentials");
    }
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
      await (
        this.platformPolicy ?? new PlatformPolicyService(this.prisma)
      ).failedLogin(user.id);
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

    const claimed = await this.prisma.userSession.updateMany({
      where: {
        id: session.id,
        userId: payload.sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { revokedAt: new Date() },
    });
    if (claimed.count !== 1) throw new UnauthorizedException("Invalid session");
    return this.issueTokens(
      payload.sub,
      Boolean(payload.rememberMe),
      session.activeRoleKey,
      session.activeJournalId,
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

  async me(
    userId: string,
    activeRoleKey?: string | null,
    activeJournalId?: string | null,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: ACTIVE_ROLE_INCLUDE,
    });

    const journalIds = [
      ...new Set(
        user.roles
          .map((entry) => entry.journalId)
          .filter((journalId): journalId is string => Boolean(journalId)),
      ),
    ];

    const hasGlobalRegisteredUser = user.roles.some(
      (entry) =>
        entry.active &&
        entry.role.active &&
        entry.role.key === "REGISTERED_USER" &&
        entry.journalId === null,
    );

    const journals = await this.prisma.journal.findMany({
      where: {
        ...(hasGlobalRegisteredUser ? {} : { id: { in: journalIds } }),
        active: true,
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        shortName: true,
      },
      orderBy: { shortName: "asc" },
    });

    return this.serializeUser(user, activeRoleKey, activeJournalId, journals);
  }

  async switchWorkspace(
    user: RequestUser,
    roleKey: string,
    journalId?: string | null,
  ) {
    const targetJournalId =
      journalId === undefined
        ? (user.activeJournalId ?? user.journalIds[0] ?? null)
        : journalId;
    if (!isRoleKey(roleKey)) {
      throw new ForbiddenException("Workspace role is not assigned");
    }

    if (targetJournalId) {
      const journal = await this.prisma.journal.findFirst({
        where: {
          id: targetJournalId,
          active: true,
          deletedAt: null,
        },
        select: { id: true },
      });

      if (!journal) {
        throw new ForbiddenException("The selected journal is not available");
      }
    }

    const isRegisteredUser = roleKey === "REGISTERED_USER";

    const assignment = await this.prisma.userRole.findFirst({
      where: {
        userId: user.sub,
        journalId: isRegisteredUser ? null : targetJournalId,
        active: true,
        role: {
          key: roleKey,
          active: true,
        },
      },
    });

    if (!assignment) {
      throw new ForbiddenException(
        "Workspace role is not assigned for the selected journal",
      );
    }

    await this.prisma.userSession.updateMany({
      where: {
        id: user.sessionId,
        userId: user.sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: {
        activeRoleKey: roleKey,
        activeJournalId: targetJournalId,
      },
    });

    if (targetJournalId) {
      await this.prisma.user.update({
        where: { id: user.sub },
        data: {
          lastActiveJournalId: targetJournalId,
        },
      });
    }

    await this.audit.log({
      userId: user.sub,
      action: "auth.workspace_switch",
      entityType: "UserSession",
      entityId: user.sessionId,
      newValues: {
        roleKey,
        journalId: targetJournalId,
      },
    });

    return this.me(user.sub, roleKey, targetJournalId);
  }

  async verifyEmail(token: string) {
    const tokenHash = hashEmailVerificationToken(token);

    const userId = await this.prisma.$transaction(async (tx) => {
      const verification = await tx.emailVerificationToken.findUnique({
        where: { tokenHash },
      });

      if (
        !verification ||
        verification.usedAt ||
        verification.expiresAt <= new Date()
      ) {
        throw new UnauthorizedException(
          "Email verification token is invalid or expired",
        );
      }

      const claimed = await tx.emailVerificationToken.updateMany({
        where: {
          id: verification.id,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: {
          usedAt: new Date(),
        },
      });

      if (claimed.count !== 1) {
        throw new UnauthorizedException(
          "Email verification token is invalid or expired",
        );
      }

      await tx.user.update({
        where: {
          id: verification.userId,
        },
        data: {
          emailVerifiedAt: new Date(),
        },
      });

      await tx.emailVerificationToken.updateMany({
        where: {
          userId: verification.userId,
          id: { not: verification.id },
          usedAt: null,
        },
        data: {
          usedAt: new Date(),
        },
      });

      return verification.userId;
    });

    await this.audit.log({
      userId,
      action: "auth.email_verified",
      entityType: "User",
      entityId: userId,
    });

    return {
      ok: true,
      verified: true,
    };
  }

  async resendVerification(emailInput: string) {
    const email = emailInput.trim().toLowerCase();

    const user = await this.prisma.user.findFirst({
      where: {
        email: {
          equals: email,
          mode: "insensitive",
        },
      },
    });

    if (!user || user.emailVerifiedAt || !user.active || user.deletedAt) {
      return { ok: true };
    }

    const token = randomBytes(32).toString("hex");
    const tokenHash = hashEmailVerificationToken(token);

    const verification = await this.prisma.$transaction(async (tx) => {
      await tx.emailVerificationToken.updateMany({
        where: {
          userId: user.id,
          usedAt: null,
        },
        data: {
          usedAt: new Date(),
        },
      });

      return tx.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt: new Date(Date.now() + this.emailVerificationTtlMs()),
        },
      });
    });

    const verificationUrl =
      `${this.webAppUrl()}/verify-email?token=` + encodeURIComponent(token);

    await this.communications.sendJournalEmail({
      category: EMAIL_CATEGORIES.account,
      type: COMMUNICATION_TYPES.emailVerification,
      senderIdentity: SENDER_IDENTITIES.system,

      toEmail: user.email,
      recipientType: "User",
      recipientName: user.fullName,

      subject: "Verify your email address - ILIRIAS Management System",
      title: "Verify your email address",
      intro:
        "You requested a new email verification link for your ILIRIAS Management System account.",
      paragraphs: [
        "To complete your registration and activate your account, please verify your email address by clicking the button below.",
        "This verification link will remain valid for 24 hours.",
      ],
      action: {
        label: "Verify Email Address",
        url: verificationUrl,
      },
      noticeTitle: "Security notice",
      notice:
        "If you did not request this email, you may safely ignore it. Please do not forward this message or share the verification link with others.",
      signOff: "SYSTEM",
      idempotencyKey: `email-verification:${verification.id}`,
    });

    await this.audit.log({
      userId: user.id,
      action: "auth.email_verification_resent",
      entityType: "User",
      entityId: user.id,
    });

    return { ok: true };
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
      await this.communications.sendJournalEmail({
        category: EMAIL_CATEGORIES.account,
        type: COMMUNICATION_TYPES.passwordReset,
        senderIdentity: SENDER_IDENTITIES.system,
        toEmail: user.email,
        recipientType: "User",
        recipientName: user.fullName,
        subject: "Reset your password - ILIRIAS Management System",
        title: "Reset your password",
        intro:
          "We received a request to reset the password for your ILIRIAS Management System account.",
        paragraphs: [
          "To choose a new password, click the button below.",
          "This password reset link will remain valid for 30 minutes.",
        ],
        action: {
          label: "Reset Password",
          url: resetUrl,
        },
        noticeTitle: "Security notice",
        notice:
          "If you did not request a password reset, you may safely ignore this email. Your password will remain unchanged unless you complete the reset process. Please do not forward this message or share the reset link with others.",
        signOff: "SYSTEM",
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

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        passwordHash: true,
        active: true,
        deletedAt: true,
      },
    });

    if (!user || !user.active || user.deletedAt) {
      throw new UnauthorizedException("Account is unavailable");
    }

    const pepper = process.env.PASSWORD_PEPPER ?? "";

    const currentPasswordValid = await argon2
      .verify(user.passwordHash, `${dto.currentPassword}${pepper}`)
      .catch(() => false);

    if (!currentPasswordValid) {
      throw new UnauthorizedException("Current password is incorrect");
    }

    const newPasswordMatchesOld = await argon2
      .verify(user.passwordHash, `${dto.newPassword}${pepper}`)
      .catch(() => false);

    if (newPasswordMatchesOld) {
      throw new BadRequestException(
        "New password must be different from current password",
      );
    }

    const passwordHash = await this.hashPassword(dto.newPassword);

    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: {
          id: userId,
          passwordHash: user.passwordHash,
          active: true,
          deletedAt: null,
        },
        data: { passwordHash },
      });

      if (updated.count !== 1) {
        throw new UnauthorizedException(
          "Account changed during password update. Please try again.",
        );
      }

      await tx.userSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    await this.audit.log({
      userId,
      action: "auth.password_changed",
      entityType: "User",
      entityId: userId,
    });

    await this.notifyAccountSecurity(user, "changed");

    return { ok: true };
  }
  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = hashResetToken(dto.token);
    const passwordHash = await this.hashPassword(dto.password);

    const termsAcceptedAt = new Date();
    const termsVersion = "1.0";
    const privacyVersion = "1.0";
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

    try {
      const recipient = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, fullName: true },
      });
      if (recipient) {
        await this.notifyAccountSecurity(recipient, "reset");
      } else {
        console.warn("Account security notification recipient unavailable.");
      }
    } catch {
      console.warn(
        "Account security notification failed after password reset.",
      );
    }

    return { ok: true };
  }

  private async notifyAccountSecurity(
    recipient: { email: string; fullName: string | null },
    event: "changed" | "reset",
  ) {
    try {
      await this.communications.sendJournalEmail({
        ...buildAccountSecurityEmail(event),
        toEmail: recipient.email,
        recipientType: "User",
        recipientName: recipient.fullName ?? undefined,
        idempotencyKey: `account-security:${randomUUID()}`,
      });
    } catch {
      console.warn(
        "Account security notification failed after password update.",
      );
    }
  }

  private async issueTokens(
    userId: string,
    rememberMe: boolean,
    requestedRoleKey?: string | null,
    requestedJournalId?: string | null,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: ACTIVE_ROLE_INCLUDE,
    });
    if (!user.active || user.deletedAt)
      throw new UnauthorizedException("Account is inactive");

    const journalIds = [
      ...new Set(
        user.roles
          .map((entry) => entry.journalId)
          .filter((journalId): journalId is string => Boolean(journalId)),
      ),
    ];

    const hasGlobalRegisteredUser = user.roles.some(
      (entry) =>
        entry.active &&
        entry.role.active &&
        entry.role.key === "REGISTERED_USER" &&
        entry.journalId === null,
    );

    const journals = await this.prisma.journal.findMany({
      where: {
        ...(hasGlobalRegisteredUser ? {} : { id: { in: journalIds } }),
        active: true,
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        shortName: true,
      },
      orderBy: { shortName: "asc" },
    });

    const serialized = this.serializeUser(
      user,
      requestedRoleKey,
      requestedJournalId,
      journals,
    );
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
        activeJournalId: serialized.activeJournalId,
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
      lastActiveJournalId: string | null;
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
    requestedJournalId?: string | null,
    journals: Array<{
      id: string;
      name: string;
      shortName: string;
    }> = [],
  ) {
    const activeJournalIds = new Set(journals.map((journal) => journal.id));

    const roles = user.roles
      .filter(
        (entry) =>
          entry.active &&
          entry.role.active &&
          (entry.journalId === null || activeJournalIds.has(entry.journalId)),
      )
      .map((entry) => ({
        key: entry.role.key,
        name: entry.role.name,
        active: true,
        primary: entry.primary,
        journalId: entry.journalId,
      }));
    const requestedAssignment =
      requestedRoleKey !== undefined
        ? user.roles.find(
            (entry) =>
              entry.active &&
              entry.role.active &&
              entry.role.key === requestedRoleKey &&
              (requestedRoleKey === "REGISTERED_USER"
                ? entry.journalId === null
                : entry.journalId === (requestedJournalId ?? null)),
          )
        : undefined;

    const lastJournalAssignment = user.lastActiveJournalId
      ? (user.roles.find(
          (entry) =>
            entry.active &&
            entry.role.active &&
            entry.journalId === user.lastActiveJournalId &&
            entry.primary,
        ) ??
        user.roles.find(
          (entry) =>
            entry.active &&
            entry.role.active &&
            entry.journalId === user.lastActiveJournalId,
        ))
      : undefined;

    const globalSystemAdministrator = user.roles.find(
      (entry) =>
        entry.active &&
        entry.role.active &&
        entry.role.key === "SYSTEM_ADMINISTRATOR" &&
        entry.journalId === null,
    );

    const activeAssignment =
      requestedAssignment ??
      globalSystemAdministrator ??
      lastJournalAssignment ??
      user.roles.find(
        (entry) => entry.active && entry.role.active && entry.primary,
      ) ??
      user.roles.find((entry) => entry.active && entry.role.active);

    const activeRoleKey = activeAssignment?.role.key ?? null;

    const activeJournalId =
      activeAssignment?.role.key === "REGISTERED_USER"
        ? (requestedJournalId ?? user.lastActiveJournalId ?? null)
        : (activeAssignment?.journalId ?? null);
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
      journals,
      primaryRoleKey: roles.find((role) => role.primary)?.key ?? null,
      activeRoleKey,
      activeJournalId,
      lastActiveJournalId: user.lastActiveJournalId,
      journalIds: activeAssignment?.journalId
        ? [activeAssignment.journalId]
        : [],
      permissions,
      redirectTo: getDefaultWorkspaceRoute({ roles, activeRoleKey }),
    };
  }

  async createOrcidAuthorizationUrl(userId: string) {
    const clientId = this.orcidClientId();
    const redirectUri = this.orcidRedirectUri();

    const state = await this.jwt.signAsync(
      {
        sub: userId,
        purpose: "ORCID_CONNECT",
        nonce: randomUUID(),
      },
      {
        secret: this.orcidStateSecret(),
        expiresIn: "10m",
      },
    );

    const url = new URL(`${this.orcidBaseUrl()}/oauth/authorize`);

    url.searchParams.set("client_id", clientId);
    url.searchParams.set("response_type", "code");
    const integrationConfig = await this.integrationSettings?.config();
    const allowWrite =
      integrationConfig?.orcidWrite &&
      this.integrationSettings?.canWriteOrcid();
    url.searchParams.set(
      "scope",
      allowWrite ? "/authenticate /activities/update" : "/authenticate",
    );
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("state", state);

    return {
      authorizationUrl: url.toString(),
    };
  }

  async completeOrcidConnection(input: {
    code?: string;
    state?: string;
    error?: string;
    errorDescription?: string;
  }) {
    if (input.error) {
      return {
        redirectUrl: `${this.webAppUrl()}/profile?orcid=cancelled`,
      };
    }

    if (!input.code || !input.state) {
      return {
        redirectUrl: `${this.webAppUrl()}/profile?orcid=invalid`,
      };
    }

    let statePayload: {
      sub: string;
      purpose: string;
    };

    try {
      statePayload = await this.jwt.verifyAsync<{
        sub: string;
        purpose: string;
      }>(input.state, {
        secret: this.orcidStateSecret(),
      });
    } catch {
      return {
        redirectUrl: `${this.webAppUrl()}/profile?orcid=invalid_state`,
      };
    }

    if (statePayload.purpose !== "ORCID_CONNECT" || !statePayload.sub) {
      return {
        redirectUrl: `${this.webAppUrl()}/profile?orcid=invalid_state`,
      };
    }

    const user = await this.prisma.user.findFirst({
      where: {
        id: statePayload.sub,
        active: true,
        deletedAt: null,
      },
      select: {
        id: true,
        email: true,
      },
    });

    if (!user) {
      return {
        redirectUrl: `${this.webAppUrl()}/profile?orcid=account_unavailable`,
      };
    }

    const tokenResponse = await fetch(`${this.orcidBaseUrl()}/oauth/token`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: this.orcidClientId(),
        client_secret: this.orcidClientSecret(),
        grant_type: "authorization_code",
        code: input.code,
        redirect_uri: this.orcidRedirectUri(),
      }).toString(),
    });

    if (!tokenResponse.ok) {
      return {
        redirectUrl: `${this.webAppUrl()}/profile?orcid=exchange_failed`,
      };
    }

    const tokenData = (await tokenResponse.json()) as {
      access_token?: string;
      token_type?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      name?: string;
      orcid?: string;
    };

    if (!tokenData.orcid) {
      return {
        redirectUrl: `${this.webAppUrl()}/profile?orcid=missing_id`,
      };
    }

    let orcid: string;

    try {
      const normalized = normalizeOrcid(tokenData.orcid);

      if (!normalized) {
        throw new Error("ORCID was empty");
      }

      orcid = normalized;
    } catch {
      return {
        redirectUrl: `${this.webAppUrl()}/profile?orcid=invalid_id`,
      };
    }

    const existingOwner = await this.prisma.user.findFirst({
      where: {
        id: {
          not: user.id,
        },
        orcid,
        deletedAt: null,
      },
      select: {
        id: true,
      },
    });

    if (existingOwner) {
      return {
        redirectUrl: `${this.webAppUrl()}/profile?orcid=already_connected`,
      };
    }

    const verifiedAt = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: {
          id: user.id,
        },
        data: {
          orcid,
          orcidVerifiedAt: verifiedAt,
        },
      });

      await tx.author.updateMany({
        where: {
          userId: user.id,
        },
        data: {
          orcid,
        },
      });
      if (this.orcidGrants)
        await this.orcidGrants.save(tx, user.id, orcid, tokenData);
    });

    await this.audit.log({
      userId: user.id,
      action: "auth.orcid_connected",
      entityType: "User",
      entityId: user.id,
      metadata: {
        orcid,
        source: "ORCID_OAUTH",
      },
    });

    return {
      redirectUrl: `${this.webAppUrl()}/profile?orcid=connected`,
    };
  }

  private orcidBaseUrl() {
    return process.env.ORCID_ENV === "production"
      ? "https://orcid.org"
      : "https://sandbox.orcid.org";
  }

  private orcidClientId() {
    const value = process.env.ORCID_CLIENT_ID?.trim();

    if (!value) {
      throw new ServiceUnavailableException(
        "ORCID client ID is not configured",
      );
    }

    return value;
  }

  private orcidClientSecret() {
    const value = process.env.ORCID_CLIENT_SECRET?.trim();

    if (!value) {
      throw new ServiceUnavailableException(
        "ORCID client secret is not configured",
      );
    }

    return value;
  }

  private orcidRedirectUri() {
    const value = process.env.ORCID_REDIRECT_URI?.trim();

    if (!value) {
      throw new ServiceUnavailableException(
        "ORCID redirect URI is not configured",
      );
    }

    return value;
  }

  private orcidStateSecret() {
    return (
      process.env.ORCID_STATE_SECRET ??
      process.env.JWT_ACCESS_SECRET ??
      process.env.JWT_SECRET ??
      ""
    );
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

  private emailVerificationTtlMs() {
    return (
      durationMs(process.env.EMAIL_VERIFICATION_TTL ?? "24h") ??
      24 * 60 * 60 * 1000
    );
  }

  private webAppUrl() {
    return (
      process.env.WEB_APP_URL ??
      process.env.FRONTEND_URL ??
      "http://localhost:3000"
    ).replace(/\/$/, "");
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

function hashEmailVerificationToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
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
