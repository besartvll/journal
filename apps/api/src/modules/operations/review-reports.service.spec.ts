import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { ReviewReportsService } from "./review-reports.service";

const reviewer = {
  sub: "reviewer-user",
  email: "reviewer@example.org",
  sessionId: "session-1",
  permissions: [PERMISSIONS.reviewsSubmit],
  roleKeys: [ROLE_KEYS.reviewer],
  activeRoleKey: ROLE_KEYS.reviewer,
  journalIds: ["journal-1"],
};

describe("ReviewReportsService", () => {
  it("requires the active Reviewer workspace", async () => {
    const service = new ReviewReportsService(
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.save(
        { assignmentId: "assignment-1", draft: true, answers: [] },
        { ...reviewer, activeRoleKey: ROLE_KEYS.handlingEditor },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("rejects an incomplete final report before persistence", async () => {
    const tx = {
      $executeRaw: jest.fn(),
      reviewerAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: "assignment-1",
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          reviewerId: "reviewer-1",
          reviewer: { id: "reviewer-1" },
          reviewRound: {
            id: "round-1",
            roundNumber: 1,
            requiredReviewCount: 2,
          },
          reviewRoundId: "round-1",
          reviewReports: [],
          manuscript: {
            id: "manuscript-1",
            manuscriptId: "26-JEA-0001",
            status: "UNDER_REVIEW",
            handlingEditorId: "editor-1",
          },
        }),
      },
      reviewReport: { create: jest.fn() },
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    const service = new ReviewReportsService(
      prisma as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.save(
        {
          assignmentId: "assignment-1",
          recommendation: "MAJOR_REVISION",
          draft: false,
          answers: [],
        },
        reviewer,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.reviewReport.create).not.toHaveBeenCalled();
  });

  it("completes the round when the required final reports exist", async () => {
    const assignment = {
      id: "assignment-1",
      manuscriptId: "manuscript-1",
      versionId: "version-1",
      reviewerId: "reviewer-1",
      reviewer: { id: "reviewer-1" },
      reviewRound: { id: "round-1", roundNumber: 1, requiredReviewCount: 2 },
      reviewRoundId: "round-1",
      reviewReports: [],
      manuscript: {
        id: "manuscript-1",
        manuscriptId: "26-JEA-0001",
        status: "UNDER_REVIEW",
        handlingEditorId: null,
      },
    };
    const tx = {
      $executeRaw: jest.fn(),
      reviewerAssignment: {
        findFirst: jest.fn().mockResolvedValue(assignment),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      reviewer: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      reviewReport: {
        create: jest.fn().mockResolvedValue({ id: "report-2" }),
        count: jest.fn().mockResolvedValue(2),
      },
      reviewAnswer: { deleteMany: jest.fn(), createMany: jest.fn() },
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    const transitions = {
      apply: jest.fn().mockResolvedValue({ recordedEmails: [] }),
    };
    const events = {
      record: jest.fn().mockResolvedValue([]),
      dispatch: jest.fn(),
    };
    const service = new ReviewReportsService(
      prisma as never,
      transitions as never,
      events as never,
    );
    const complete = {
      assignmentId: "assignment-1",
      recommendation: "MAJOR_REVISION" as const,
      overallAssessment: "The study is promising but needs revision.",
      originalityAssessment: "The contribution is sufficiently original.",
      methodologyAssessment: "The method needs a robustness check.",
      literatureReviewAssessment: "The literature coverage is appropriate.",
      clarityStructureAssessment: "The structure is clear overall.",
      academicContributionAssessment: "The contribution is relevant.",
      commentsToAuthors: "Please address the methodological limitations.",
      conflictOfInterestDeclaration: "No conflict of interest.",
      draft: false,
      answers: [],
    };

    await service.save(complete, reviewer);

    expect(transitions.apply).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "COMPLETE_REVIEWS",
      }),
    );
    expect(tx.reviewerAssignment.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ id: "assignment-1" }),
      data: expect.objectContaining({ status: "COMPLETED" }),
    });
  });

  it("does not double-adjust counters for a concurrent final submission", async () => {
    const assignment = {
      id: "assignment-1",
      manuscriptId: "manuscript-1",
      versionId: "version-1",
      reviewerId: "reviewer-1",
      reviewer: { id: "reviewer-1" },
      reviewRoundId: "round-1",
      reviewRound: { id: "round-1", roundNumber: 1, requiredReviewCount: 2 },
      reviewReports: [{ id: "report-1", lockedAt: null }],
      manuscript: {
        id: "manuscript-1",
        manuscriptId: "26-JEA-0001",
        status: "UNDER_REVIEW",
        handlingEditorId: null,
      },
    };
    const tx = {
      $executeRaw: jest.fn(),
      reviewerAssignment: {
        findFirst: jest.fn().mockResolvedValue(assignment),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      reviewReport: { update: jest.fn().mockResolvedValue({ id: "report-1" }) },
      reviewAnswer: { deleteMany: jest.fn(), createMany: jest.fn() },
      reviewer: { updateMany: jest.fn() },
    };
    const events = { record: jest.fn().mockResolvedValue([]) };
    const service = new ReviewReportsService(
      { $transaction: jest.fn((callback) => callback(tx)) } as never,
      {} as never,
      events as never,
    );

    await expect(
      service.save(completeReport(), reviewer),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.reviewer.updateMany).not.toHaveBeenCalled();
  });

  it("maps the one-report constraint to a conflict response", async () => {
    const service = new ReviewReportsService(
      {
        $transaction: jest.fn().mockRejectedValue({ code: "P2002" }),
      } as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.save(completeReport(), reviewer),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("reopens a completed round through an audited workflow transition", async () => {
    const report = {
      id: "report-1",
      assignmentId: "assignment-1",
      assignment: {
        reviewerId: "reviewer-1",
        manuscriptId: "manuscript-1",
        versionId: "version-1",
        reviewRoundId: "round-1",
        manuscript: {
          status: "REVIEWS_COMPLETED",
          manuscriptId: "26-JEA-0001",
        },
      },
    };
    const tx = {
      $executeRaw: jest.fn(),
      reviewReport: {
        findUnique: jest.fn().mockResolvedValue({ reviewRoundId: "round-1" }),
        findFirst: jest.fn().mockResolvedValue(report),
        update: jest.fn().mockResolvedValue({ ...report, draft: true }),
      },
      reviewerAssignment: { update: jest.fn() },
      reviewer: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const transitions = {
      apply: jest.fn().mockResolvedValue({ recordedEmails: [] }),
    };
    const events = { dispatch: jest.fn() };
    const service = new ReviewReportsService(
      { $transaction: jest.fn((callback) => callback(tx)) } as never,
      transitions as never,
      events as never,
    );

    await service.reopen("report-1", {
      ...reviewer,
      sub: "editor-1",
      activeRoleKey: ROLE_KEYS.handlingEditor,
    });

    expect(transitions.apply).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "REOPEN_REVIEW",
      }),
    );
  });
});

function completeReport() {
  return {
    assignmentId: "assignment-1",
    recommendation: "MAJOR_REVISION" as const,
    overallAssessment: "The study is promising but needs revision.",
    originalityAssessment: "The contribution is sufficiently original.",
    methodologyAssessment: "The method needs a robustness check.",
    literatureReviewAssessment: "The literature coverage is appropriate.",
    clarityStructureAssessment: "The structure is clear overall.",
    academicContributionAssessment: "The contribution is relevant.",
    commentsToAuthors: "Please address the methodological limitations.",
    conflictOfInterestDeclaration: "No conflict of interest.",
    draft: false,
    answers: [],
  };
}
