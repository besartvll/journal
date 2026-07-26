import { DashboardService } from "./dashboard.service";

function user(activeRoleKey: string) {
  return {
    sub: "user-1",
    email: "user@example.org",
    sessionId: "session-1",
    permissions: [],
    roleKeys: [activeRoleKey],
    activeRoleKey,
    journalIds: ["journal-1"],
  };
}

function prismaMock() {
  const count = jest.fn().mockResolvedValue(0);
  return {
    manuscript: { count, findMany: jest.fn().mockResolvedValue([]) },
    reviewerAssignment: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    },
    reviewReport: { count: jest.fn().mockResolvedValue(0) },
    communicationLog: { count: jest.fn().mockResolvedValue(0) },
    productionRecord: { count: jest.fn().mockResolvedValue(0) },
  };
}

describe("DashboardService resource scopes", () => {
  it("limits handling editor metrics to active manuscript assignments", async () => {
    const prisma = prismaMock();
    const service = new DashboardService(prisma as never);

    await service.handlingEditor(user("HANDLING_EDITOR"));

    expect(prisma.manuscript.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        editorAssignments: {
          some: { editorId: "user-1", active: true },
        },
      }),
    });
  });

  it("limits reviewer metrics to the signed-in reviewer", async () => {
    const prisma = prismaMock();
    const service = new DashboardService(prisma as never);

    await service.reviewer(user("REVIEWER"));

    expect(prisma.reviewerAssignment.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        reviewer: { userId: "user-1", active: true },
      }),
    });
  });

  it("limits author metrics to owned or authored manuscripts", async () => {
    const prisma = prismaMock();
    const service = new DashboardService(prisma as never);

    await service.author(user("AUTHOR"));

    expect(prisma.manuscript.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        OR: [
          { createdById: "user-1" },
          { authors: { some: { author: { userId: "user-1" } } } },
        ],
      }),
    });
  });

  it("limits production metrics to the assigned journal and production stages", async () => {
    const prisma = prismaMock();
    const service = new DashboardService(prisma as never);

    await service.production(user("PRODUCTION_EDITOR"));

    expect(prisma.manuscript.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          journalId: { in: ["journal-1"] },
          status: {
            in: expect.arrayContaining(["ACCEPTED", "PUBLISHED"]),
          },
        }),
      }),
    );
  });
});
