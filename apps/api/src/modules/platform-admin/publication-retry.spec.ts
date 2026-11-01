import { PublicationRetryController } from "./publication-retry.controller";

describe("Safe publication retries", () => {
  const id = "issue-publication-11111111-1111-4111-8111-111111111111";
  it("retries the existing failed job once and records intent before mutation", async () => {
    const order: string[] = [];
    const job = {
      name: "publish-issue",
      getState: jest.fn().mockResolvedValue("failed"),
      retry: jest.fn(async () => {
        order.push("retry");
      }),
    };
    const queue = { getJob: jest.fn().mockResolvedValue(job), add: jest.fn() };
    const prisma = {
      auditLog: {
        create: jest.fn(async () => {
          order.push("audit");
        }),
      },
    };
    const controller = new PublicationRetryController(
      queue as never,
      prisma as never,
    );
    await controller.retry(id, { confirm: true }, { sub: "admin" } as never);
    expect(order).toEqual(["audit", "retry"]);
    expect(queue.add).not.toHaveBeenCalled();
    expect(job.retry).toHaveBeenCalledWith("failed");
    job.getState.mockResolvedValue("waiting");
    await expect(
      controller.retry(id, { confirm: true }, { sub: "admin" } as never),
    ).rejects.toThrow("Only failed");
    expect(job.retry).toHaveBeenCalledTimes(1);
  });
  it("does not retry when audit recording fails", async () => {
    const job = {
      name: "publish-issue",
      getState: jest.fn().mockResolvedValue("failed"),
      retry: jest.fn(),
    };
    const controller = new PublicationRetryController(
      { getJob: jest.fn().mockResolvedValue(job) } as never,
      {
        auditLog: {
          create: jest.fn().mockRejectedValue(new Error("Database down")),
        },
      } as never,
    );
    await expect(
      controller.retry(id, { confirm: true }, { sub: "admin" } as never),
    ).rejects.toThrow();
    expect(job.retry).not.toHaveBeenCalled();
  });
});
