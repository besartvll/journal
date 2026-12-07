import { buildReviewerReminderEmail } from "../communications/reviewer-reminder-email";
import { Injectable } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { PrismaService } from "../../prisma/prisma.service";
import { CommunicationsService } from "../communications/communications.service";

const DAY = 86_400_000;

@Injectable()
export class RemindersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly communications: CommunicationsService,
    @InjectQueue("reminders") private readonly reminderQueue: Queue,
  ) {}

  async scheduleDueReminders(now = new Date()) {
    const rules = await this.prisma.reminderRule.findMany({
      where: { active: true },
    });
    const activeAssignments = await this.prisma.reviewerAssignment.findMany({
      where: {
        active: true,
        reviewSubmittedAt: null,
        status: { notIn: ["DECLINED", "CANCELLED", "COMPLETED"] },
      },
      include: {
        reviewer: true,
        manuscript: { include: { journal: true } },
        version: true,
      },
    });

    const executions = [];
    for (const assignment of activeAssignments) {
      for (const rule of rules.filter((item) => item.category === "review")) {
        if (!assignment.reviewDueAt) continue;
        const triggerDate = new Date(
          assignment.reviewDueAt.getTime() + rule.offsetDays * DAY,
        );
        if (triggerDate > now) continue;
        const executionKey = `${rule.id}:${assignment.id}:${triggerDate.toISOString().slice(0, 10)}`;
        const execution = await this.prisma.reminderExecution.upsert({
          where: { executionKey },
          update: {},
          create: {
            ruleId: rule.id,
            reviewerAssignmentId: assignment.id,
            manuscriptId: assignment.manuscriptId,
            dueAt: triggerDate,
            executionKey,
          },
        });
        if (!execution.executedAt) {
          await this.reminderQueue.add(
            "execute",
            { executionId: execution.id },
            { jobId: executionKey, attempts: 3 },
          );
          executions.push(execution);
        }
      }
    }
    return { queued: executions.length, executions };
  }

  async execute(executionId: string) {
    const execution = await this.prisma.reminderExecution.findUniqueOrThrow({
      where: { id: executionId },
      include: {
        rule: true,
        reviewerAssignment: {
          include: {
            reviewer: true,
            manuscript: { include: { journal: true } },
            version: true,
          },
        },
      },
    });
    if (execution.executedAt || !execution.reviewerAssignment) return execution;
    const assignment = execution.reviewerAssignment;
    const reminder = buildReviewerReminderEmail({
      journal: {
        name: assignment.manuscript.journal.name,
        shortName: assignment.manuscript.journal.shortName,
      },
      recipientName: assignment.reviewer.name,
      manuscriptReference:
        assignment.manuscript.manuscriptId ?? assignment.manuscriptId,
      manuscriptTitle: assignment.manuscript.title,
      dueDate: assignment.reviewDueAt?.toISOString().slice(0, 10) ?? null,
    });

    await this.communications.logSystemEmail({
      manuscriptId: assignment.manuscriptId,
      versionId: assignment.versionId,
      toEmail: assignment.reviewer.email,
      recipientType: "Reviewer",
      communicationType: "Reviewer Reminder",
      subject: reminder.subject,
      relatedReviewerAssignmentId: assignment.id,
      plainTextBody: reminder.text,
      htmlBody: reminder.html,
      notes: "Reviewer reminder prepared from the current assignment.",
    });
    await this.prisma.reviewerAssignment.update({
      where: { id: assignment.id },
      data: { reminderCount: { increment: 1 }, lastReminderAt: new Date() },
    });
    return this.prisma.reminderExecution.update({
      where: { id: execution.id },
      data: { executedAt: new Date(), deliveryStatus: "QUEUED" },
    });
  }
}
