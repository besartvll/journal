import Redis from "ioredis";
import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Public } from "./common/public.decorator";
import { PrismaService } from "./prisma/prisma.service";
import { StorageService } from "./storage/storage.service";

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  @Get()
  @Public()
  async health() {
    const checks = await this.collectChecks();
    const ready =
      checks.database === "ok" &&
      (process.env.NODE_ENV !== "production" ||
        (checks.redis === "ok" && checks.storage === "ok"));
    const body = {
      status: ready ? "ok" : "degraded",
      checks,
      timestamp: new Date().toISOString(),
    };
    if (!ready) throw new ServiceUnavailableException(body);
    return body;
  }

  @Get("live")
  @Public()
  live() {
    return {
      status: "ok",
      checks: { application: "ok" },
      timestamp: new Date().toISOString(),
    };
  }

  @Get("ready")
  @Public()
  async ready() {
    return this.health();
  }

  @Get("database")
  @Public()
  async database() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return {
        status: "ok",
        checks: { database: "ok" },
        timestamp: new Date().toISOString(),
      };
    } catch {
      throw new ServiceUnavailableException({
        status: "degraded",
        checks: { database: "unavailable" },
        timestamp: new Date().toISOString(),
      });
    }
  }

  private async collectChecks() {
    const [database, redis, storage] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
      this.checkStorage(),
    ]);
    return { application: "ok", database, redis, storage };
  }

  private async checkDatabase() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return "ok";
    } catch {
      return "unavailable";
    }
  }

  private async checkRedis() {
    if (!process.env.REDIS_URL) return "not_configured";
    const redis = new Redis(process.env.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 1000,
      commandTimeout: 1000,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
      enableOfflineQueue: false,
    });
    redis.on("error", () => undefined);
    try {
      await redis.connect();
      return (await redis.ping()) === "PONG" ? "ok" : "unavailable";
    } catch {
      return "unavailable";
    } finally {
      redis.disconnect();
    }
  }

  private async checkStorage() {
    return this.storage.checkBucketAccess();
  }

}
