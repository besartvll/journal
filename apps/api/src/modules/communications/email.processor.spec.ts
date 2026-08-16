jest.mock("nodemailer", () => ({
  __esModule: true,
  default: { createTransport: jest.fn() },
}));

import nodemailer from "nodemailer";
import { EmailProcessor } from "./email.processor";

describe("EmailProcessor failure handling", () => {
  it("records a failed SMTP attempt and rethrows for BullMQ retry", async () => {
    const sendMail = jest.fn().mockRejectedValue(new Error("smtp unavailable"));
    (nodemailer.createTransport as jest.Mock).mockReturnValue({ sendMail });
    const prisma = {
      emailQueue: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: "queue-1",
          status: "QUEUED",
          toEmail: "user@example.org",
          ccEmails: [],
          subject: "Subject",
          htmlBody: "<p>Body</p>",
          plainTextBody: "Body",
        }),
        update: jest.fn(),
      },
      communicationLog: { updateMany: jest.fn() },
    };
    const processor = new EmailProcessor(prisma as never);

    await expect(
      processor.process({
        data: { idempotencyKey: "email-key", communicationLogId: "log-1" },
      } as never),
    ).rejects.toThrow("smtp unavailable");
    expect(prisma.emailQueue.update).toHaveBeenCalledWith({
      where: { id: "queue-1" },
      data: expect.objectContaining({
        status: "FAILED",
        attempts: { increment: 1 },
        failureReason: "smtp unavailable",
      }),
    });
    expect(prisma.communicationLog.updateMany).toHaveBeenCalledWith({
      where: { id: "log-1" },
      data: expect.objectContaining({ deliveryStatus: "FAILED" }),
    });
  });

  it("does not resend an email already accepted by SMTP", async () => {
    const sendMail = jest.fn();
    (nodemailer.createTransport as jest.Mock).mockReturnValue({ sendMail });
    const prisma = {
      emailQueue: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          status: "SENT",
          smtpMessageId: "message-1",
        }),
      },
      communicationLog: { updateMany: jest.fn() },
    };
    const processor = new EmailProcessor(prisma as never);

    await processor.process({
      data: { idempotencyKey: "email-key", communicationLogId: "log-1" },
    } as never);

    expect(sendMail).not.toHaveBeenCalled();
    expect(prisma.communicationLog.updateMany).toHaveBeenCalledWith({
      where: { id: "log-1" },
      data: { deliveryStatus: "SENT", smtpMessageId: "message-1" },
    });
  });
});
