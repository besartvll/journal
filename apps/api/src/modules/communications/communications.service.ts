import { Injectable } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { PrismaService } from "../../prisma/prisma.service";
import { emailJobId } from "./email-job-id";
import {
  type CommunicationType,
  type EmailCategory,
  type SenderIdentity,
  senderFor,
} from "./email-classification";
import { renderJournalEmail, type JournalEmailAction } from "./email-template";

@Injectable()
export class CommunicationsService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue("email") private readonly emailQueue: Queue,
  ) {}

  async sendJournalEmail(input: {
    manuscriptId?: string;
    versionId?: string;

    category: EmailCategory;
    type: CommunicationType;
    senderIdentity: SenderIdentity;

    toEmail: string;
    ccEmails?: string[];
    recipientType: string;
    recipientName?: string;

    subject: string;
    title: string;
    intro?: string;
    paragraphs?: string[];
    action?: JournalEmailAction;
    noticeTitle?: string;
    notice?: string;
    signOff?: "EDITORIAL" | "SYSTEM" | "PRODUCTION";

    relatedReviewerAssignmentId?: string;
    relatedEditorialDecisionId?: string;
    relatedRevisionId?: string;

    idempotencyKey?: string;
  }) {
    const sender = senderFor(input.senderIdentity);

    const manuscript = input.manuscriptId
      ? await this.prisma.manuscript.findUnique({
          where: { id: input.manuscriptId },
          select: {
            journal: { select: { name: true, shortName: true } },
          },
        })
      : null;

    if (input.manuscriptId && !manuscript) {
      throw new Error("Cannot render journal email: manuscript not found");
    }

    const rendered = renderJournalEmail({
      journal: manuscript?.journal ?? null,
      category: input.category,
      recipientName: input.recipientName,
      title: input.title,
      preheader: input.subject,
      intro: input.intro,
      paragraphs: input.paragraphs,
      action: input.action,
      noticeTitle: input.noticeTitle,
      notice: input.notice,
      signOff: input.signOff,
    });

    const log = await this.prisma.communicationLog.create({
      data: {
        manuscriptId: input.manuscriptId,
        versionId: input.versionId,
        toEmail: input.toEmail,
        ccEmails: input.ccEmails ?? [],
        recipientType: input.recipientType,
        communicationType: input.type,
        emailCategory: input.category,
        senderIdentity: input.senderIdentity,
        fromName: sender.name,
        fromEmail: sender.email,
        replyToEmail: sender.replyToEmail,
        subject: input.subject,
        direction: "OUTGOING",
        deliveryStatus: "QUEUED",
        relatedReviewerAssignmentId: input.relatedReviewerAssignmentId,
        relatedEditorialDecisionId: input.relatedEditorialDecisionId,
        relatedRevisionId: input.relatedRevisionId,
      },
    });

    const idempotencyKey = input.idempotencyKey ?? `${input.type}:${log.id}`;

    await this.prisma.emailQueue.upsert({
      where: { idempotencyKey },
      update: {},
      create: {
        idempotencyKey,
        toEmail: input.toEmail,
        ccEmails: input.ccEmails ?? [],
        subject: input.subject,

        emailCategory: input.category,
        senderIdentity: input.senderIdentity,
        fromName: sender.name,
        fromEmail: sender.email,
        replyToEmail: sender.replyToEmail,

        htmlBody: rendered.html,
        plainTextBody: rendered.text,
      },
    });

    await this.enqueueRecordedEmail(idempotencyKey, log.id);

    return log;
  }

  async logSystemEmail(input: {
    manuscriptId?: string;
    versionId?: string;
    toEmail: string;
    ccEmails?: string[];
    recipientType: string;
    communicationType: string;
    subject: string;
    notes?: string;
    plainTextBody?: string;
    htmlBody?: string;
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

    const plainTextBody = input.plainTextBody ?? input.notes ?? input.subject;

    const htmlBody =
      input.htmlBody ??
      `<p>${escapeHtml(plainTextBody).replace(/\n/g, "<br />")}</p>`;

    await this.prisma.emailQueue.upsert({
      where: { idempotencyKey },
      update: {},
      create: {
        idempotencyKey,
        toEmail: input.toEmail,
        ccEmails: input.ccEmails ?? [],
        subject: input.subject,
        htmlBody,
        plainTextBody,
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
        {
          idempotencyKey,
          communicationLogId,
        },
        {
          jobId: emailJobId(idempotencyKey),
          attempts: 5,
          backoff: {
            type: "exponential",
            delay: 10_000,
          },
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
          data: {
            deliveryStatus: "FAILED",
            notes: failureReason,
          },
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
