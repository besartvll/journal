import net from "node:net";
import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Public } from "./common/public.decorator";
import { PrismaService } from "./prisma/prisma.service";

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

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
    if (!process.env.S3_ENDPOINT) return "not_configured";
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1000);
      const response = await fetch(process.env.S3_ENDPOINT, {
        method: "HEAD",
        signal: controller.signal,
      });
      clearTimeout(timeout);
      return response.status < 500 ? "ok" : "unavailable";
    } catch {
      return "unavailable";
    }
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
