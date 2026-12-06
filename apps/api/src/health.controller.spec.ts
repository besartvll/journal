import { ServiceUnavailableException } from "@nestjs/common";
import { HealthController } from "./health.controller";

describe("HealthController", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.NODE_ENV = "test";
    delete process.env.REDIS_URL;
    delete process.env.S3_ENDPOINT;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("returns ok when the database is reachable", async () => {
    const controller = new HealthController(
      {
        $queryRaw: jest.fn().mockResolvedValue([{ "?column?": 1 }]),
      } as never,
      {
        checkBucketAccess: jest.fn().mockResolvedValue("not_configured"),
      } as never,
    );

    await expect(controller.health()).resolves.toMatchObject({
      status: "ok",
      checks: {
        application: "ok",
        database: "ok",
        redis: "not_configured",
        storage: "not_configured",
      },
    });
  });

  it("requires Redis and storage in production", async () => {
    process.env.NODE_ENV = "production";
    const controller = new HealthController(
      { $queryRaw: jest.fn().mockResolvedValue([{ "?column?": 1 }]) } as never,
      {
        checkBucketAccess: jest.fn().mockResolvedValue("unavailable"),
      } as never,
    );
    await expect(controller.ready()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it("returns 503 when the database is unavailable", async () => {
    const controller = new HealthController(
      {
        $queryRaw: jest.fn().mockRejectedValue(new Error("database down")),
      } as never,
      {
        checkBucketAccess: jest.fn().mockResolvedValue("not_configured"),
      } as never,
    );

    await expect(controller.health()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
