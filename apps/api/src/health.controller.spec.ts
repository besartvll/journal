import { ServiceUnavailableException } from "@nestjs/common";
import { HealthController } from "./health.controller";

describe("HealthController", () => {
  function controller(down?: string) {
    return new HealthController({
      collect: jest.fn().mockResolvedValue({
        checkedAt: new Date().toISOString(),
        postgres: { status: down === "postgres" ? "unavailable" : "healthy" },
        redis: { status: down === "redis" ? "unavailable" : "healthy" },
        minio: { status: down === "minio" ? "unavailable" : "healthy" },
        queues: [{ secret: "must-not-leak" }],
      }),
    } as never);
  }
  it("returns readiness without administrative details", async () => {
    const result = await controller().health();
    expect(result.status).toBe("ok");
    expect(Object.keys(result).sort()).toEqual(["status", "timestamp"]);
  });
  it.each(["postgres", "redis", "minio"])(
    "returns 503 when %s is unavailable",
    async (service) => {
      await expect(controller(service).ready()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    },
  );
  it("keeps liveness independent of infrastructure", () => {
    expect(controller("postgres").live().status).toBe("ok");
  });
});
