import { ManuscriptsService } from "./manuscripts.service";

describe("Submission email transaction boundary", () => {
  function setup(failTransaction = false) {
    let committed = false;
    const transactionError = new Error("Transaction failed");
    const recorded = {
      manuscriptId: "manuscript-1",
      idempotencyKey: "submission-acknowledgement:manuscript-1:version-1",
      communicationLogId: "communication-1",
    };

    const prisma = {
      journal: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: "journal-1",
          name: "Journal of Applied Research",
          shortName: "JAR",
        }),
      },
      manuscript: { count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn().mockImplementation(async () => {
        if (failTransaction) throw transactionError;
        committed = true;
        return recorded;
      }),
    };

    const communications = {
      enqueueRecordedEmail: jest.fn().mockImplementation(async () => {
        expect(committed).toBe(true);
        return true;
      }),
    };

    const service = new ManuscriptsService(
      prisma as never,
      { log: jest.fn() } as never,
      communications as never,
      {} as never,
      {} as never,
    );

    const findOne = jest
      .spyOn(service, "findOne")
      .mockResolvedValue({ id: "manuscript-1" } as never);

    const dto = {
      journalId: "journal-1",
      articleTypeId: "article-type-1",
      title: "Test manuscript",
      abstract: "Test abstract",
      language: "en",
      keywords: [],
      jelCodes: ["A10", "B21"],
      authors: [
        {
          firstName: "Test",
          lastName: "Author",
          email: "author@example.invalid",
          authorOrder: 1,
          role: "Corresponding Author",
          isCorresponding: true,
          institution: "Test institution",
          country: "Test country",
        },
      ],
    };

    const user = {
      sub: "user-1",
      email: "author@example.invalid",
      sessionId: "session-1",
      permissions: [],
      roleKeys: ["AUTHOR"],
      activeRoleKey: "AUTHOR",
      journalIds: ["journal-1"],
    };

    return {
      service,
      prisma,
      communications,
      findOne,
      dto,
      user,
      recorded,
      transactionError,
    };
  }

  it("enqueues the recorded email only after the transaction resolves", async () => {
    const context = setup();
    await context.service.submit(context.dto as never, context.user as never);

    expect(context.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(context.communications.enqueueRecordedEmail).toHaveBeenCalledTimes(
      1,
    );
    expect(context.communications.enqueueRecordedEmail).toHaveBeenCalledWith(
      context.recorded.idempotencyKey,
      context.recorded.communicationLogId,
    );
    expect(context.findOne).toHaveBeenCalledWith(
      context.recorded.manuscriptId,
      context.user,
    );
  });

  it("does not enqueue or fetch the result when the transaction rejects", async () => {
    const context = setup(true);
    await expect(
      context.service.submit(context.dto as never, context.user as never),
    ).rejects.toThrow(context.transactionError);

    expect(context.communications.enqueueRecordedEmail).not.toHaveBeenCalled();
    expect(context.findOne).not.toHaveBeenCalled();
  });
});
