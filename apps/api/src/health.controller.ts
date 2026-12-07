import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { Public } from "./common/public.decorator";
import { PlatformHealthService } from "./modules/platform-admin/platform-health.service";

@Controller("health")
export class HealthController {
  constructor(private readonly healthChecks: PlatformHealthService) {}

  @Get()
  @Public()
  async health() {
    const checks = await this.healthChecks.collect();
    const ready = [checks.postgres, checks.redis, checks.minio].every(
      (check) => check.status === "healthy",
    );
    const result = {
      status: ready ? "ok" : "degraded",
      timestamp: checks.checkedAt,
    };
    if (!ready) throw new ServiceUnavailableException(result);
    return result;
  }

  @Get("live")
  @Public()
  live() {
    return { status: "ok", timestamp: new Date().toISOString() };
  }

  @Get("ready")
  @Public()
  ready() {
    return this.health();
  }

  @Get("database")
  @Public()
  async database() {
    const checks = await this.healthChecks.collect();
    const result = {
      status: checks.postgres.status === "healthy" ? "ok" : "degraded",
      timestamp: checks.checkedAt,
    };
    if (result.status !== "ok") throw new ServiceUnavailableException(result);
    return result;
  }
}
