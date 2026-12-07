import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaService } from "../prisma/prisma.service";
import { PERMISSIONS_KEY } from "./permissions.decorator";
import { PUBLIC_KEY } from "./public.decorator";

@Injectable()
export class RbacGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const header = request.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException("Missing bearer token");

    let payload: { sub: string; sessionId?: string };
    try {
      payload = await this.jwt.verifyAsync(token, {
        secret: process.env.JWT_ACCESS_SECRET,
      });
    } catch {
      throw new UnauthorizedException("Invalid bearer token");
    }

    if (!payload.sessionId) {
      throw new UnauthorizedException("Session-bound access token required");
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sessionId },
      include: {
        user: {
          include: {
            roles: {
              where: { active: true, role: { active: true } },
              include: {
                role: {
                  include: {
                    permissions: { include: { permission: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      !session.user.active ||
      session.user.deletedAt
    ) {
      throw new UnauthorizedException("Account is inactive");
    }

    // Legacy global Reviewer assignments must never grant journal privileges.
    const roles = session.user.roles.filter(
      (entry) => entry.role.key !== "REVIEWER" || entry.journalId !== null,
    );

    const activeRole = session.activeRoleKey
      ? roles.find(
          (entry) =>
            entry.role.key === session.activeRoleKey &&
            (session.activeRoleKey === "REGISTERED_USER"
              ? entry.journalId === null
              : entry.journalId === session.activeJournalId),
        )
      : (roles.find((entry) => entry.primary) ?? roles[0]);

    if (session.activeRoleKey && !activeRole) {
      throw new UnauthorizedException(
        "Workspace assignment is no longer active",
      );
    }

    if (session.activeJournalId) {
      const activeJournal = await this.prisma.journal.findFirst({
        where: {
          id: session.activeJournalId,
          active: true,
          deletedAt: null,
        },
        select: { id: true },
      });

      if (!activeJournal) {
        throw new UnauthorizedException(
          "The active journal is no longer available",
        );
      }
    }

    const activeRoleKey = activeRole?.role.key ?? null;
    if (
      activeRoleKey &&
      !["SYSTEM_ADMINISTRATOR", "REGISTERED_USER"].includes(activeRoleKey) &&
      (!session.activeJournalId ||
        activeRole?.journalId !== session.activeJournalId)
    ) {
      throw new UnauthorizedException(
        "A journal-scoped workspace is required for this role",
      );
    }
    const permissions = [
      ...new Set(
        (activeRole?.role.permissions ?? []).map(
          ({ permission }) => permission.key,
        ),
      ),
    ];
    request.user = {
      sub: session.user.id,
      email: session.user.email,
      sessionId: session.id,
      permissions,
      roleKeys: activeRoleKey ? [activeRoleKey] : [],
      activeRoleKey,
      activeJournalId: session.activeJournalId ?? null,
      journalIds: session.activeJournalId ? [session.activeJournalId] : [],
    };

    const required =
      this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    if (!required.length) return true;

    const effectivePermissions = new Set<string>(permissions);
    const allowed = required.some((permission) =>
      effectivePermissions.has(permission),
    );
    if (!allowed) throw new ForbiddenException("Insufficient permission");
    return true;
  }
}
