import { IssuePublicationProcessor } from "./issue-publication.processor";

describe("Scheduled issue publication", () => {
  it("claims publication only once and never publishes manuscript drafts", async () => {
    let claimed = false;
    const issue = {
      id: "issue",
      status: "SCHEDULED",
      scheduledAt: new Date(Date.now() - 1000),
      publishedAt: null,
      volume: { journalId: "journal" },
    };
    const prisma = {
      issue: {
        findUnique: jest.fn().mockResolvedValue(issue),
        updateMany: jest.fn(async () => {
          if (claimed) return { count: 0 };
          claimed = true;
          return { count: 1 };
        }),
      },
      auditLog: { create: jest.fn() },
      manuscript: { updateMany: jest.fn() },
      $transaction: jest.fn(async (callback): Promise<unknown> =>
        callback(prisma),
      ),
    };
    const integrations = { captureIssue: jest.fn() };
    const processor = new IssuePublicationProcessor(
      prisma as never,
      {} as never,
      {} as never,
      integrations as never,
    );
    const job = {
      name: "publish-issue",
      data: { issueId: "issue", scheduledAt: issue.scheduledAt.toISOString() },
    };
    await Promise.all([
      processor.process(job as never),
      processor.process(job as never),
    ]);
    await processor.process(job as never);
    expect(integrations.captureIssue).toHaveBeenCalledTimes(1);
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect(prisma.manuscript.updateMany).not.toHaveBeenCalled();
    expect(prisma.issue.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "issue",
          status: "SCHEDULED",
          scheduledAt: issue.scheduledAt,
        },
      }),
    );
  });
  it("ignores cancelled, superseded and future schedules", async () => {
    const prisma = {
      issue: { findUnique: jest.fn() },
      $transaction: jest.fn(),
    };
    const processor = new IssuePublicationProcessor(
      prisma as never,
      {} as never,
      {} as never,
    );
    for (const issue of [
      { status: "DRAFT", scheduledAt: new Date() },
      { status: "SCHEDULED", scheduledAt: new Date(Date.now() + 60000) },
    ]) {
      prisma.issue.findUnique.mockResolvedValue(issue);
      await processor.process({
        name: "publish-issue",
        data: { issueId: "issue" },
      } as never);
    }
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
