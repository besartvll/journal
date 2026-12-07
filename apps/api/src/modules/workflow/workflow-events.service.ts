import { Injectable } from "@nestjs/common";
import type { Prisma } from "@jms/database";
import type { RequestUser } from "../../common/current-user.decorator";
import { CommunicationsService } from "../communications/communications.service";

export type WorkflowRecipient = {
  userId?: string;
  email?: string;
  recipientType: string;
};

export type RecordedEmail = {
  idempotencyKey: string;
  communicationLogId: string;
};

export type WorkflowEventInput = {
  actor: RequestUser | null;
  action: string;
  entityType: string;
  entityId: string;
  manuscriptId?: string;
  versionId?: string | null;
  reviewRoundId?: string | null;
  journalId?: string | null;
  previousValues?: unknown;
  newValues?: unknown;
  metadata?: unknown;
  title: string;
  body: string;
  htmlBody?: string;
  recipients?: WorkflowRecipient[];
};

@Injectable()
export class WorkflowEventsService {
  constructor(private readonly communications: CommunicationsService) {}

  async record(
    tx: Prisma.TransactionClient,
    input: WorkflowEventInput,
  ): Promise<RecordedEmail[]> {
    const journalId =
      input.journalId ??
      (input.manuscriptId
        ? (
            await tx.manuscript?.findUnique({
              where: { id: input.manuscriptId },
              select: { journalId: true },
            })
          )?.journalId
        : undefined);
    const audit = await tx.auditLog.create({
      data: {
        userId: input.actor?.sub ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        previousValues: input.previousValues as Prisma.InputJsonValue,
        newValues: input.newValues as Prisma.InputJsonValue,
        sessionId: input.actor?.sessionId ?? null,
        activeRoleKey: input.actor?.activeRoleKey ?? null,
        manuscriptId: input.manuscriptId,
        versionId: input.versionId,
        reviewRoundId: input.reviewRoundId,
        journalId,
        metadata: input.metadata as Prisma.InputJsonValue,
      },
    });

    const recipients = uniqueRecipients(input.recipients ?? []);
    const notificationRecipients = recipients.filter(
      (recipient): recipient is WorkflowRecipient & { userId: string } =>
        Boolean(recipient.userId),
    );
    if (notificationRecipients.length) {
      await tx.notification.createMany({
        data: notificationRecipients.map((recipient) => ({
          userId: recipient.userId,
          journalId,
          category: input.action,
          title: input.title,
          body: input.body,
          entityType: input.entityType,
          entityId: input.entityId,
        })),
      });
    }

    const recorded: RecordedEmail[] = [];
    const emailRecipients = [
      ...new Map(
        recipients
          .filter((entry) => entry.email)
          .map((recipient) => [recipient.email!.toLowerCase(), recipient]),
      ).values(),
    ];

    for (const recipient of emailRecipients) {
      const email = recipient.email!.toLowerCase();
      const communication = await tx.communicationLog.create({
        data: {
          manuscriptId: input.manuscriptId,
          versionId: input.versionId,
          toEmail: email,
          recipientType: recipient.recipientType,
          communicationType: input.action,
          subject: input.title,
          direction: "OUTGOING",
          deliveryStatus: "QUEUED",
          notes: input.body,
        },
      });
      const idempotencyKey = `${audit.id}:${email}`;
      await tx.emailQueue.create({
        data: {
          idempotencyKey,
          toEmail: email,
          subject: input.title,
          htmlBody:
            input.htmlBody ??
            `<p>${escapeHtml(input.body).replace(/\n/g, "<br />")}</p>`,
          plainTextBody: input.body,
        },
      });
      recorded.push({
        idempotencyKey,
        communicationLogId: communication.id,
      });
    }
    return recorded;
  }

  async dispatch(recorded: RecordedEmail[]) {
    await Promise.all(
      recorded.map(({ idempotencyKey, communicationLogId }) =>
        this.communications.enqueueRecordedEmail(
          idempotencyKey,
          communicationLogId,
        ),
      ),
    );
  }
}

function uniqueRecipients(recipients: WorkflowRecipient[]) {
  const seen = new Set<string>();
  return recipients.filter((recipient) => {
    const key = `${recipient.userId ?? ""}:${recipient.email?.toLowerCase() ?? ""}:${recipient.recipientType}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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
