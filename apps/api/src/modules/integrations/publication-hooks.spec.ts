import { JournalsService } from "../journals/journals.service";
import {
  IssuePublicationProcessor,
  ISSUE_PUBLICATION_JOB,
} from "../journals/issue-publication.processor";
import { IssueStatus } from "@prisma/client";
import { PERMISSIONS } from "@jms/shared";
describe("Issue publication integration hooks", () => {
  function setup() {
    const issue = {
      id: "issue1",
      volumeId: "vol1",
      status: IssueStatus.SCHEDULED,
      scheduledAt: new Date(Date.now() - 60000),
      publishedAt: null,
      volume: { journalId: "j1" },
    };
    const tx: any = {
      issue: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest
          .fn()
          .mockImplementation(async ({ data }: any) => ({ ...issue, ...data })),
      },
      auditLog: { create: jest.fn() },
    };
    const prisma: any = {
      issue: { findUnique: jest.fn().mockResolvedValue(issue) },
      $transaction: jest.fn((f: any) => f(tx)),
    };
    const integrations: any = {
      captureIssue: jest.fn().mockResolvedValue(undefined),
    };
    const audit: any = { log: jest.fn() };
    const queue: any = { getJob: jest.fn().mockResolvedValue(null) };
    return { issue, tx, prisma, integrations, audit, queue };
  }
  it("captures direct issue publication within the publication transaction", async () => {
    const { issue, tx, prisma, integrations, audit, queue } = setup();
    const service = new JournalsService(
      prisma,
      audit,
      queue,
      {} as never,
      integrations,
    );
    (service as any).requireIssueInJournal = jest.fn().mockResolvedValue(issue);
    await service.publishIssue("j1", "vol1", "issue1", {
      sub: "admin",
      permissions: [PERMISSIONS.journalsUpdate],
      journalIds: [],
      activeRoleKey: "SYSTEM_ADMINISTRATOR",
    } as never);
    expect(integrations.captureIssue).toHaveBeenCalledWith(tx, "issue1");
    expect(tx.issue.update).toHaveBeenCalled();
  });
  it("captures scheduled issue publication in the same way", async () => {
    const { issue, tx, prisma, integrations, audit, queue } = setup();
    const worker = new IssuePublicationProcessor(
      prisma,
      audit,
      queue,
      integrations,
    );
    await worker.process({
      name: ISSUE_PUBLICATION_JOB,
      data: { issueId: issue.id, scheduledAt: issue.scheduledAt.toISOString() },
    } as never);
    expect(integrations.captureIssue).toHaveBeenCalledWith(tx, "issue1");
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "journal.issue.publish.scheduled",
        }),
      }),
    );
  });
  it("propagates outbox storage failure instead of committing an untracked issue publication", async () => {
    const { issue, prisma, integrations, audit, queue } = setup();
    integrations.captureIssue.mockRejectedValue(new Error("database failure"));
    const worker = new IssuePublicationProcessor(
      prisma,
      audit,
      queue,
      integrations,
    );
    await expect(
      worker.process({
        name: ISSUE_PUBLICATION_JOB,
        data: { issueId: issue.id },
      } as never),
    ).rejects.toThrow("database failure");
    expect(audit.log).not.toHaveBeenCalled();
  });
});
