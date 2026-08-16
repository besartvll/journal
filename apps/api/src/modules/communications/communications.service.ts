import { Injectable } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { PrismaService } from "../../prisma/prisma.service";
import { emailJobId } from "./email-job-id";

@Injectable()
export class CommunicationsService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue("email") private readonly emailQueue: Queue,
  ) {}

  async logSystemEmail(input: {
    manuscriptId?: string;
    versionId?: string;
    toEmail: string;
    ccEmails?: string[];
    recipientType: string;
    communicationType: string;
    subject: string;
    notes?: string;
    relatedReviewerAssignmentId?: string;
    relatedEditorialDecisionId?: string;
    relatedRevisionId?: string;
    idempotencyKey?: string;
  }) {
    const log = await this.prisma.communicationLog.create({
      data: {
        manuscriptId: input.manuscriptId,
        versionId: input.versionId,
        toEmail: input.toEmail,
        ccEmails: input.ccEmails ?? [],
        recipientType: input.recipientType,
        communicationType: input.communicationType,
        subject: input.subject,
        direction: "OUTGOING",
        deliveryStatus: "QUEUED",
        relatedReviewerAssignmentId: input.relatedReviewerAssignmentId,
        relatedEditorialDecisionId: input.relatedEditorialDecisionId,
        relatedRevisionId: input.relatedRevisionId,
        notes: input.notes,
      },
    });

    const idempotencyKey =
      input.idempotencyKey ?? `${input.communicationType}:${log.id}`;
    await this.prisma.emailQueue.upsert({
      where: { idempotencyKey },
      update: {},
      create: {
        idempotencyKey,
        toEmail: input.toEmail,
        ccEmails: input.ccEmails ?? [],
        subject: input.subject,
        htmlBody: `<p>${escapeHtml(input.notes ?? input.subject)}</p>`,
        plainTextBody: input.notes ?? input.subject,
      },
    });
    await this.enqueueRecordedEmail(idempotencyKey, log.id);
    return log;
  }

  async enqueueRecordedEmail(
    idempotencyKey: string,
    communicationLogId: string,
  ) {
    try {
      await this.emailQueue.add(
        "send",
        { idempotencyKey, communicationLogId },
        {
          jobId: emailJobId(idempotencyKey),
          attempts: 5,
          backoff: { type: "exponential", delay: 10_000 },
        },
      );
      return true;
    } catch (error) {
      const failureReason =
        error instanceof Error ? error.message : "Email queue unavailable";
      await this.prisma.$transaction([
        this.prisma.emailQueue.update({
          where: { idempotencyKey },
          data: {
            status: "FAILED",
            failureReason,
            attempts: { increment: 1 },
          },
        }),
        this.prisma.communicationLog.update({
          where: { id: communicationLogId },
          data: { deliveryStatus: "FAILED", notes: failureReason },
        }),
      ]);
      return false;
    }
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const replacements: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return replacements[character];
  });
}
