import { buildReviewDeadlineReminderEmail } from "../communications/review-deadline-reminder-email";
import { OnModuleInit } from "@nestjs/common";
import { InjectQueue, Processor, WorkerHost } from "@nestjs/bullmq";
import { Job, Queue } from "bullmq";
import { PrismaService } from "../../prisma/prisma.service";
import { CommunicationsService } from "../communications/communications.service";

const REVIEW_REMINDER_QUEUE = "review-deadline-reminders";
const DEFAULT_REMINDER_DAYS = 5;
const ONE_HOUR_MS = 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

@Processor(REVIEW_REMINDER_QUEUE)
export class ReviewDeadlineReminderProcessor
  extends WorkerHost
  implements OnModuleInit
{
  constructor(
    private readonly prisma: PrismaService,
    private readonly communications: CommunicationsService,
    @InjectQueue(REVIEW_REMINDER_QUEUE)
    private readonly queue: Queue,
  ) {
    super();
  }

  async onModuleInit() {
    await this.ensureDefaultRules();

    await this.queue.add(
      "scan-review-deadlines",
      {},
      {
        jobId: "review-deadline-reminder-scan",
        repeat: { every: ONE_HOUR_MS },
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    );
  }

  async process(job: Job) {
    if (job.name !== "scan-review-deadlines") return;

    await this.markOverdueAssignments();
    await this.sendDueSoonReminders();
  }

  private async ensureDefaultRules() {
    const journals = await this.prisma.journal.findMany({
      where: {
        active: true,
        deletedAt: null,
      },
      select: { id: true },
    });

    for (const journal of journals) {
      const activeRule = await this.prisma.reminderRule.findFirst({
        where: {
          journalId: journal.id,
          category: "REVIEW_DEADLINE",
          relativeTo: "REVIEW_DUE_AT",
          active: true,
        },
        select: { id: true },
      });

      if (activeRule) continue;

      const offsetDays = -DEFAULT_REMINDER_DAYS;

      await this.prisma.reminderRule.upsert({
        where: {
          journalId_category_offsetDays_relativeTo: {
            journalId: journal.id,
            category: "REVIEW_DEADLINE",
            offsetDays,
            relativeTo: "REVIEW_DUE_AT",
          },
        },
        update: {
          name: "Review deadline reminder",
          recipientTypes: ["REVIEWER"],
          active: true,
        },
        create: {
          journalId: journal.id,
          name: "Review deadline reminder",
          category: "REVIEW_DEADLINE",
          offsetDays,
          relativeTo: "REVIEW_DUE_AT",
          recipientTypes: ["REVIEWER"],
          active: true,
        },
      });
    }
  }

  private async markOverdueAssignments() {
    const now = new Date();

    await this.prisma.reviewerAssignment.updateMany({
      where: {
        active: true,
        invitationResponse: "ACCEPTED",
        reviewSubmittedAt: null,
        reviewDueAt: { lt: now },
        status: {
          in: ["ACCEPTED", "REVIEW_IN_PROGRESS", "DUE_SOON"],
        },
      },
      data: {
        status: "OVERDUE",
      },
    });
  }

  private async sendDueSoonReminders() {
    const now = new Date();

    const rules = await this.prisma.reminderRule.findMany({
      where: {
        active: true,
        category: "REVIEW_DEADLINE",
        relativeTo: "REVIEW_DUE_AT",
      },
      select: {
        id: true,
        journalId: true,
        offsetDays: true,
      },
    });

    for (const rule of rules) {
      const reminderDays = Math.max(1, Math.abs(rule.offsetDays));

      const windowEnd = new Date(now.getTime() + reminderDays * ONE_DAY_MS);

      const assignments = await this.prisma.reviewerAssignment.findMany({
        where: {
          active: true,
          invitationResponse: "ACCEPTED",
          reviewSubmittedAt: null,
          reviewDueAt: {
            gt: now,
            lte: windowEnd,
          },
          status: {
            in: ["ACCEPTED", "REVIEW_IN_PROGRESS", "DUE_SOON"],
          },
          manuscript: {
            journalId: rule.journalId,
          },
        },
        include: {
          reviewer: {
            include: {
              user: true,
            },
          },
          manuscript: {
            select: {
              id: true,
              manuscriptId: true,
              title: true,
              journal: {
                select: { name: true, shortName: true },
              },
            },
          },
        },
      });

      for (const assignment of assignments) {
        if (!assignment.reviewDueAt) continue;

        const executionKey = [
          "review-deadline-reminder",
          rule.id,
          assignment.id,
          assignment.reviewDueAt.toISOString(),
        ].join(":");

        const alreadyExecuted = await this.prisma.reminderExecution.findUnique({
          where: { executionKey },
          select: { id: true },
        });

        if (alreadyExecuted) continue;

        const execution = await this.prisma.reminderExecution.create({
          data: {
            ruleId: rule.id,
            reviewerAssignmentId: assignment.id,
            manuscriptId: assignment.manuscriptId,
            executionKey,
            dueAt: assignment.reviewDueAt,
          },
        });

        try {
          const reminderSentAt = new Date();

          await this.prisma.reviewerAssignment.update({
            where: { id: assignment.id },
            data: {
              status: "DUE_SOON",
              reminderCount: { increment: 1 },
              lastReminderAt: reminderSentAt,
            },
          });

          const reviewerEmail =
            assignment.reviewer.user?.email ?? assignment.reviewer.email;

          const dueDate = assignment.reviewDueAt.toLocaleDateString("en-GB", {
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          });

          const reminder = buildReviewDeadlineReminderEmail({
            journal: assignment.manuscript.journal,
            recipientName: assignment.reviewer.name,
            manuscriptReference:
              assignment.manuscript.manuscriptId ?? assignment.manuscriptId,
            manuscriptTitle: assignment.manuscript.title,
            dueDate,
          });

          await this.communications.logSystemEmail({
            manuscriptId: assignment.manuscriptId,
            versionId: assignment.versionId,
            toEmail: reviewerEmail,
            recipientType: "Reviewer",
            communicationType: "Review Deadline Reminder",
            subject: reminder.subject,
            plainTextBody: reminder.text,
            htmlBody: reminder.html,
            notes: "Automated review deadline reminder.",
            relatedReviewerAssignmentId: assignment.id,
            idempotencyKey: executionKey,
          });

          await this.prisma.reminderExecution.update({
            where: { id: execution.id },
            data: {
              executedAt: reminderSentAt,
              deliveryStatus: "QUEUED",
              failureReason: null,
            },
          });
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "Unknown reminder failure";

          await this.prisma.reminderExecution.update({
            where: { id: execution.id },
            data: {
              executedAt: new Date(),
              deliveryStatus: "FAILED",
              failureReason: message,
            },
          });

          throw error;
        }
      }
    }
  }
}
