import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { PlatformPolicyService } from "./platform-policy.service";

@Injectable()
export class SystemAdministratorGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    if (
      context.switchToHttp().getRequest().user?.activeRoleKey !==
      "SYSTEM_ADMINISTRATOR"
    ) {
      throw new ForbiddenException(
        "Only the System Administrator can access these settings",
      );
    }
    return true;
  }
}

// Exact method/path pairs; no blanket prefix bypass for public API endpoints.
const EXEMPT = new Set([
  "GET /health",
  "GET /health/live",
  "GET /health/ready",
  "GET /health/database",
  "GET /api/maintenance/status",
  "POST /api/auth/login",
  "POST /api/auth/refresh",
  "GET /api/platform/identity",
  "POST /api/auth/logout",
  "GET /api/auth/me",
  "POST /api/auth/workspace",
]);

@Injectable()
export class MaintenanceGuard implements CanActivate {
  constructor(private readonly policy: PlatformPolicyService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const path = (request.originalUrl ?? request.url).split("?")[0];
    if (
      EXEMPT.has(`${request.method} ${path}`) ||
      request.user?.activeRoleKey === "SYSTEM_ADMINISTRATOR"
    )
      return true;
    let mode;
    try {
      mode = await this.policy.maintenance();
    } catch {
      throw new ServiceUnavailableException(
        "Platform availability could not be checked",
      );
    }
    if (mode.enabled) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: "MAINTENANCE_MODE",
        message: mode.message,
      });
    }
    return true;
  }
}
