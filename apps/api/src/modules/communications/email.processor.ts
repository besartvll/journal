import { Optional } from "@nestjs/common";
import { EmailBrandingService } from "./email-branding.service";
import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job } from "bullmq";
import nodemailer from "nodemailer";
import { PrismaService } from "../../prisma/prisma.service";

@Processor("email", { drainDelay: 1 })
export class EmailProcessor extends WorkerHost {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly branding?: EmailBrandingService,
  ) {
    super();
  }

  async process(
    job: Job<{
      idempotencyKey: string;
      communicationLogId: string;
    }>,
  ) {
    const queued = await this.prisma.emailQueue.findUniqueOrThrow({
      where: {
        idempotencyKey: job.data.idempotencyKey,
      },
    });

    if (queued.status === "SENT") {
      await this.prisma.communicationLog.updateMany({
        where: {
          id: job.data.communicationLogId,
        },
        data: {
          deliveryStatus: "SENT",
          smtpMessageId: queued.smtpMessageId,
        },
      });

      return;
    }

    const transporter = nodemailer.createTransport({
      host: smtpHost(process.env.SMTP_HOST),
      port: Number(process.env.SMTP_PORT ?? 1025),
      secure: Number(process.env.SMTP_PORT ?? 1025) === 465,
      requireTLS:
        process.env.NODE_ENV === "production" &&
        Number(process.env.SMTP_PORT ?? 1025) !== 465,
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
      auth: process.env.SMTP_USER
        ? {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
          }
        : undefined,
    });

    const fromAddress = queued.fromEmail
      ? formatAddress(queued.fromName, queued.fromEmail)
      : process.env.SMTP_FROM;

    let sent: Awaited<ReturnType<typeof transporter.sendMail>>;

    try {
      const branded = this.branding
        ? await this.branding.forDelivery(queued.htmlBody)
        : { html: queued.htmlBody, attachments: [] };

      sent = await transporter.sendMail({
        from: fromAddress,
        replyTo: queued.replyToEmail ?? undefined,
        to: queued.toEmail,
        cc: queued.ccEmails,
        subject: queued.subject,
        html: branded.html ?? undefined,
        attachments: branded.attachments,
        text: queued.plainTextBody,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown email failure";

      await this.prisma.emailQueue.update({
        where: {
          id: queued.id,
        },
        data: {
          status: "FAILED",
          attempts: { increment: 1 },
          failureReason: message,
        },
      });

      await this.prisma.communicationLog.updateMany({
        where: {
          id: job.data.communicationLogId,
        },
        data: {
          deliveryStatus: "FAILED",
          notes: message,
        },
      });

      throw error;
    }

    await this.prisma.emailQueue.update({
      where: {
        id: queued.id,
      },
      data: {
        status: "SENT",
        sentAt: new Date(),
        attempts: { increment: 1 },
        smtpMessageId: sent.messageId,
        failureReason: null,
      },
    });

    await this.prisma.communicationLog.updateMany({
      where: {
        id: job.data.communicationLogId,
      },
      data: {
        deliveryStatus: "SENT",
        smtpMessageId: sent.messageId,
      },
    });
  }
}

function formatAddress(name: string | null, email: string) {
  if (!name) return email;

  const safeName = name.replace(/"/g, "'");
  return `"${safeName}" <${email}>`;
}

export function smtpHost(value?: string) {
  return !value || value === "localhost" ? "127.0.0.1" : value;
}
