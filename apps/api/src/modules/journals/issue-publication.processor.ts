import { OnModuleInit } from "@nestjs/common";
import { InjectQueue, Processor, WorkerHost } from "@nestjs/bullmq";
import { IssueStatus } from "@prisma/client";
import { Job, Queue } from "bullmq";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";

export const ISSUE_PUBLICATION_QUEUE = "issue-publication";
export const ISSUE_PUBLICATION_JOB = "publish-issue";

@Processor(ISSUE_PUBLICATION_QUEUE)
export class IssuePublicationProcessor
  extends WorkerHost
  implements OnModuleInit
{
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @InjectQueue(ISSUE_PUBLICATION_QUEUE)
    private readonly queue: Queue,
  ) {
    super();
  }

  async onModuleInit() {
    const scheduledIssues = await this.prisma.issue.findMany({
      where: {
        status: IssueStatus.SCHEDULED,
        scheduledAt: { not: null },
      },
      select: {
        id: true,
        scheduledAt: true,
      },
    });

    for (const issue of scheduledIssues) {
      if (!issue.scheduledAt) continue;

      await this.queue.add(
        ISSUE_PUBLICATION_JOB,
        {
          issueId: issue.id,
          scheduledAt: issue.scheduledAt.toISOString(),
        },
        {
          jobId: this.jobId(issue.id),
          delay: Math.max(0, issue.scheduledAt.getTime() - Date.now()),
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      );
    }
  }

  async process(job: Job<{ issueId: string; scheduledAt?: string }>) {
    if (job.name !== ISSUE_PUBLICATION_JOB) return;

    const issue = await this.prisma.issue.findUnique({
      where: { id: job.data.issueId },
      include: {
        volume: {
          select: {
            journalId: true,
          },
        },
      },
    });

    if (!issue) return;

    if (issue.status !== IssueStatus.SCHEDULED) return;

    if (!issue.scheduledAt) return;

    if (
      job.data.scheduledAt &&
      issue.scheduledAt.toISOString() !== job.data.scheduledAt
    ) {
      return;
    }

    if (issue.scheduledAt.getTime() > Date.now()) {
      return;
    }

    const publishedAt = new Date();

    const updated = await this.prisma.issue.update({
      where: { id: issue.id },
      data: {
        status: IssueStatus.PUBLISHED,
        scheduledAt: null,
        publishedAt,
      },
    });

    await this.audit.log({
      action: "journal.issue.publish.scheduled",
      entityType: "Issue",
      entityId: issue.id,
      journalId: issue.volume.journalId,
      activeRoleKey: null,
      previousValues: {
        status: issue.status,
        scheduledAt: issue.scheduledAt.toISOString(),
        publishedAt: issue.publishedAt?.toISOString() ?? null,
      },
      newValues: {
        status: updated.status,
        scheduledAt: null,
        publishedAt: updated.publishedAt?.toISOString() ?? null,
      },
      metadata: {
        trigger: "scheduled-publication",
        queue: ISSUE_PUBLICATION_QUEUE,
      },
    });
  }

  private jobId(issueId: string) {
    return `issue-publication-${issueId}`;
  }
}
