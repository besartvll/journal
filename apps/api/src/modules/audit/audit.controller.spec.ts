import { AuditController } from "./audit.controller";

describe("AuditController journal isolation", () => {
  it("always scopes journal-assigned users to their active journal", async () => {
    const prisma = {
      auditLog: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      $transaction: jest.fn((operations) => Promise.all(operations)),
    };
    const controller = new AuditController(prisma as never);

    await controller.list(
      { page: 1, pageSize: 25 },
      {
        sub: "auditor-1",
        email: "auditor@example.org",
        sessionId: "session-1",
        permissions: ["audit.view"],
        roleKeys: ["READ_ONLY_AUDITOR"],
        activeRoleKey: "READ_ONLY_AUDITOR",
        journalIds: ["journal-1"],
      },
    );

    expect(prisma.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { journalId: { in: ["journal-1"] } } }),
    );
    expect(prisma.auditLog.count).toHaveBeenCalledWith({
      where: { journalId: { in: ["journal-1"] } },
    });
  });
});
