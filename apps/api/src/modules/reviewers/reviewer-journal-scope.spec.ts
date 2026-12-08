import {
  ForbiddenException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { ReviewerApplicationsService } from "./reviewer-applications.service";

const editor = {
  sub: "editor-1",
  sessionId: "session-1",
  activeRoleKey: "MANAGING_EDITOR",
  activeJournalId: "journal-a",
  journalIds: ["journal-a"],
  permissions: [],
  roleKeys: ["MANAGING_EDITOR"],
  email: "editor@example.org",
};

function setup(
  existingRole: object | null = null,
  journalId: string | null = "journal-a",
) {
  const application = {
    id: "application-1",
    userId: "reviewer-user",
    email: "applicant@example.org",
    firstName: "Test",
    lastName: "Applicant",
    fullName: "Test Applicant",
    status: "SUBMITTED",
    journalId,
    updatedAt: new Date(),
    jelCodes: [],
    representativePublications: [],
    documents: [],
    researchInterests: [],
    keywords: [],
    journalsReviewed: [],
  };
  const tx = {
    reviewerApplication: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest
        .fn()
        .mockResolvedValue({ ...application, status: "APPROVED" }),
    },
    reviewer: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: "reviewer-1" }),
    },
    reviewerJelCode: { updateMany: jest.fn() },
    role: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: "reviewer-role", active: true }),
    },
    userRole: {
      findFirst: jest.fn().mockResolvedValue(existingRole),
      create: jest.fn(),
      update: jest.fn(),
    },
    user: { update: jest.fn() },
  };
  const prisma = {
    reviewerApplication: {
      findFirst: jest.fn().mockResolvedValue(application),
      findMany: jest.fn().mockResolvedValue([]),
    },
    journal: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ name: "Journal A", shortName: "JA" }),
    },
    user: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ firstName: "Test", lastName: "Applicant" }),
      findUnique: jest.fn().mockResolvedValue({
        email: "account@example.org",
        fullName: "Account Owner",
      }),
    },
    $transaction: jest.fn(async (callback) => callback(tx)),
  };
  const communications = {
    sendJournalEmail: jest.fn().mockResolvedValue(undefined),
  };
  const service = new ReviewerApplicationsService(
    prisma as never,
    {} as never,
    communications as never,
  );
  jest
    .spyOn(
      service as unknown as { validateSubmission: () => string[] },
      "validateSubmission",
    )
    .mockReturnValue([]);
  return { service, prisma, tx, communications };
}

describe("Reviewer approval journal boundaries", () => {
  it("rejects editorial access without an active authorized journal", async () => {
    const { service, prisma } = setup();
    await expect(
      service.listEditorial({}, {
        ...editor,
        activeJournalId: "journal-b",
      } as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.reviewerApplication.findMany).not.toHaveBeenCalled();
  });

  it("filters both editorial lists and detail queries by the active journal", async () => {
    const { service, prisma } = setup();
    await service.listEditorial({}, editor as never);
    await service.getEditorial("application-1", editor as never);
    expect(prisma.reviewerApplication.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ journalId: "journal-a" }),
      }),
    );
    expect(prisma.reviewerApplication.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ journalId: "journal-a" }),
      }),
    );
  });

  it("denies approval when the scoped application lookup returns no row", async () => {
    const { service, prisma, communications } = setup();
    prisma.reviewerApplication.findFirst.mockResolvedValue(null as never);
    await expect(
      service.approve("other-journal-application", {}, editor as never),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(communications.sendJournalEmail).not.toHaveBeenCalled();
  });

  it("creates only a journal-specific role and emails the registered account after commit", async () => {
    const { service, tx, communications, prisma } = setup();
    await service.approve("application-1", {}, editor as never);
    expect(tx.userRole.findFirst).toHaveBeenCalledWith({
      where: {
        userId: "reviewer-user",
        roleId: "reviewer-role",
        journalId: "journal-a",
      },
    });
    expect(tx.userRole.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        journalId: "journal-a",
        userId: "reviewer-user",
      }),
    });
    expect(communications.sendJournalEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: "account@example.org",
        journal: { name: "Journal A", shortName: "JA" },
        type: "ROLE_CHANGED",
        intro: expect.stringContaining("Journal A"),
      }),
    );
    expect(prisma.$transaction.mock.invocationCallOrder[0]).toBeLessThan(
      communications.sendJournalEmail.mock.invocationCallOrder[0],
    );
  });

  it("reactivates an inactive journal role and sends one notification", async () => {
    const { service, tx, communications } = setup({
      id: "assignment-1",
      active: false,
    });
    await service.approve("application-1", {}, editor as never);
    expect(tx.userRole.update).toHaveBeenCalledWith({
      where: { id: "assignment-1" },
      data: { active: true },
    });
    expect(communications.sendJournalEmail).toHaveBeenCalledTimes(1);
  });

  it("does not notify again for an already active journal role", async () => {
    const { service, communications, tx } = setup({
      id: "assignment-1",
      active: true,
    });
    await service.approve("application-1", {}, editor as never);
    expect(communications.sendJournalEmail).not.toHaveBeenCalled();
    expect(tx.userRole.create).not.toHaveBeenCalled();
  });

  it("requires verified journal linkage for a legacy application", async () => {
    const { service, prisma, communications } = setup(null, null);
    await expect(
      service.approve("application-1", {}, {
        ...editor,
        activeRoleKey: "SYSTEM_ADMINISTRATOR",
      } as never),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(communications.sendJournalEmail).not.toHaveBeenCalled();
  });

  it("does not send email if a concurrent approval already claimed the application", async () => {
    const { service, tx, communications } = setup();
    tx.reviewerApplication.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.approve("application-1", {}, editor as never),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(communications.sendJournalEmail).not.toHaveBeenCalled();
    expect(tx.userRole.create).not.toHaveBeenCalled();
  });
});
