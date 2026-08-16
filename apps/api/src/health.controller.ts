import net from "node:net";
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
    const body = {
      status: checks.database === "ok" ? "ok" : "degraded",
      checks,
      timestamp: new Date().toISOString(),
    };
    if (checks.database !== "ok") throw new ServiceUnavailableException(body);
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
    try {
      const url = new URL(process.env.REDIS_URL);
      await this.checkTcp(url.hostname, Number(url.port || 6379));
      return "ok";
    } catch {
      return "unavailable";
    }
  }

  private async checkStorage() {
    return this.storage.checkBucketAccess();
  }

  private checkTcp(host: string, port: number) {
    return new Promise<void>((resolve, reject) => {
      const socket = net.createConnection({ host, port });
      socket.setTimeout(1000);
      socket.once("connect", () => {
        socket.destroy();
        resolve();
      });
      socket.once("timeout", () => {
        socket.destroy();
        reject(new Error("timeout"));
      });
      socket.once("error", reject);
    });
  }
}
