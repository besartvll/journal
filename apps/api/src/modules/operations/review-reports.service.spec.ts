import { BadRequestException, ForbiddenException } from "@nestjs/common";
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
      reviewReports: [],
      manuscript: {
        id: "manuscript-1",
        manuscriptId: "26-JEA-0001",
        status: "UNDER_REVIEW",
        handlingEditorId: null,
      },
    };
    const tx = {
      reviewerAssignment: {
        findFirst: jest.fn().mockResolvedValue(assignment),
        update: jest.fn(),
      },
      reviewer: { update: jest.fn() },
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
    expect(tx.reviewerAssignment.update).toHaveBeenCalledWith({
      where: { id: "assignment-1" },
      data: expect.objectContaining({ status: "COMPLETED" }),
    });
  });
});
