import { CommunicationsService } from "./communications.service";
import { emailJobId } from "./email-job-id";
import { smtpHost } from "./email.processor";

describe("email queue dispatch", () => {
  it("creates deterministic BullMQ-safe job identifiers", () => {
    const first = emailJobId("workflow:event:user@example.org");
    expect(first).toBe(emailJobId("workflow:event:user@example.org"));
    expect(first).toMatch(/^email-[a-f0-9]{64}$/);
    expect(first).not.toContain(":");
  });

  it("uses the IPv4 loopback for local SMTP without changing service hosts", () => {
    expect(smtpHost("localhost")).toBe("127.0.0.1");
    expect(smtpHost("mailpit")).toBe("mailpit");
  });

  it("records queue failures and increments the attempt count", async () => {
    const prisma = {
      emailQueue: { update: jest.fn() },
      communicationLog: { update: jest.fn() },
      $transaction: jest.fn((operations) => Promise.all(operations)),
    };
    const queue = { add: jest.fn().mockRejectedValue(new Error("redis down")) };
    const service = new CommunicationsService(prisma as never, queue as never);

    await expect(
      service.enqueueRecordedEmail("workflow:event:user@example.org", "log-1"),
    ).resolves.toBe(false);
    expect(queue.add).toHaveBeenCalledWith(
      "send",
      expect.any(Object),
      expect.objectContaining({
        jobId: expect.stringMatching(/^email-[a-f0-9]{64}$/),
        attempts: 5,
      }),
    );
    expect(prisma.emailQueue.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ attempts: { increment: 1 } }),
      }),
    );
  });
});
