import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { ReviewRoundsService } from "./review-rounds.service";

const handlingEditor = {
  sub: "editor-1",
  email: "editor@example.org",
  sessionId: "session-1",
  permissions: [PERMISSIONS.reviewersInvite],
  roleKeys: [ROLE_KEYS.handlingEditor],
  activeRoleKey: ROLE_KEYS.handlingEditor,
  journalIds: ["journal-1"],
};

describe("ReviewRoundsService", () => {
  it("requires the active Handling Editor workspace", async () => {
    const service = new ReviewRoundsService(
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.start(
        "manuscript-1",
        { requiredReviewCount: 2 },
        { ...handlingEditor, activeRoleKey: ROLE_KEYS.managingEditor },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("hides manuscripts not assigned to the active Handling Editor", async () => {
    const tx = {
      manuscript: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    const service = new ReviewRoundsService(
      prisma as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.start("manuscript-1", { requiredReviewCount: 2 }, handlingEditor),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
  it("creates the next review round for a submitted revision in preparation", async () => {
    const transaction = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
          journalId: "journal-1",
          status: "REVISION_SUBMITTED",
          currentVersionId: "version-2",
          editorAssignments: [
            {
              id: "assignment-1",
              editorId: "editor-1",
              assignmentRole: "HANDLING_EDITOR",
              active: true,
            },
          ],
        }),
      },

      reviewRound: {
        findFirst: jest.fn().mockImplementation(({ where }) => {
          if (where?.versionId === "version-2") {
            return Promise.resolve(null);
          }

          return Promise.resolve({
            id: "round-1",
            manuscriptId: "manuscript-1",
            versionId: "version-1",
            roundNumber: 1,
            status: "REVIEWS_COMPLETED",
          });
        }),

        create: jest.fn().mockResolvedValue({
          id: "round-2",
          manuscriptId: "manuscript-1",
          versionId: "version-2",
          roundNumber: 2,
          requiredReviewCount: 2,
          status: "PREPARATION",
          sourceReviewRoundId: "round-1",
          proposedHandlingEditorId: "editor-1",
        }),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(transaction)),
    };

    const transitions = {
      apply: jest.fn().mockResolvedValue({
        manuscript: {
          id: "manuscript-1",
          status: "REVIEWER_SELECTION",
          currentVersionId: "version-2",
        },
        recordedEmails: [],
      }),
    };

    const events = {
      record: jest.fn().mockResolvedValue([]),
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new ReviewRoundsService(
      prisma as never,
      transitions as never,
      events as never,
    );

    await service.start(
      "manuscript-1",
      { requiredReviewCount: 2 },
      handlingEditor,
    );

    expect(transaction.manuscript.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "manuscript-1",
          status: {
            in: [
              "UNDER_INITIAL_EDITORIAL_REVIEW",
              "REVISION_SUBMITTED",
            ],
          },
        }),
      }),
    );

    expect(transaction.reviewRound.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          manuscriptId: "manuscript-1",
          versionId: "version-2",
          roundNumber: 2,
          requiredReviewCount: 2,
          status: "PREPARATION",
          sourceReviewRoundId: "round-1",
          proposedHandlingEditorId: "editor-1",
        }),
      }),
    );

    expect(transitions.apply).not.toHaveBeenCalled();

    expect(events.record).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        action: "workflow.review_round_prepared",
        entityType: "ReviewRound",
        entityId: "round-2",
        manuscriptId: "manuscript-1",
        versionId: "version-2",
        reviewRoundId: "round-2",
        newValues: expect.objectContaining({
          roundNumber: 2,
          status: "PREPARATION",
          sourceReviewRoundId: "round-1",
          proposedHandlingEditorId: "editor-1",
        }),
      }),
    );

    expect(events.dispatch).toHaveBeenCalledWith([]);
  });
  it("allows the Managing Editor to confirm the proposed Handling Editor", async () => {
    const transaction = {
      reviewRound: {
        findFirst: jest.fn().mockResolvedValue({
          id: "round-2",
          manuscriptId: "manuscript-1",
          versionId: "version-2",
          roundNumber: 2,
          requiredReviewCount: 2,
          status: "PREPARATION",
          sourceReviewRoundId: "round-1",
          proposedHandlingEditorId: "editor-1",
          handlingEditorConfirmedAt: null,
          manuscript: {
            id: "manuscript-1",
            journalId: "journal-1",
            status: "REVISION_SUBMITTED",
            deletedAt: null,
            journal: {
              defaultReviewDays: 30,
            },
          },
          version: {
            versionId: "26-JEA-0001-002",
          },
        }),
        update: jest.fn().mockResolvedValue({
          id: "round-2",
          confirmedHandlingEditorId: "editor-1",
        }),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue({
          id: "editor-1",
          fullName: "Handling Editor One",
          email: "editor1@example.org",
        }),
      },
      editorAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: "assignment-1",
          manuscriptId: "manuscript-1",
          editorId: "editor-1",
          assignmentRole: "HANDLING_EDITOR",
          active: true,
        }),
        update: jest.fn(),
        create: jest.fn(),
      },
      manuscript: {
        update: jest.fn(),
      },
      reviewerAssignment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "reviewer-assignment-old-1",
            reviewerId: "reviewer-1",
            reviewerName: "Reviewer One",
            invitationResponseAt: new Date("2026-07-01T00:00:00.000Z"),
            conflictOfInterestDeclaration: "NO_CONFLICT",
            reviewer: {
              id: "reviewer-1",
              userId: "reviewer-user-1",
              email: "reviewer1@example.org",
              maximumActiveReviews: 3,
            },
          },
          {
            id: "reviewer-assignment-old-2",
            reviewerId: "reviewer-2",
            reviewerName: "Reviewer Two",
            invitationResponseAt: new Date("2026-07-01T00:00:00.000Z"),
            conflictOfInterestDeclaration: "NO_CONFLICT",
            reviewer: {
              id: "reviewer-2",
              userId: "reviewer-user-2",
              email: "reviewer2@example.org",
              maximumActiveReviews: 3,
            },
          },
        ]),
        count: jest.fn().mockResolvedValue(0),
        create: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({
              id: `assignment-${data.reviewerId}`,
              ...data,
            }),
          ),
      },
      reviewer: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(transaction)),
    };

    const transitions = {
      apply: jest.fn().mockResolvedValue({
        recordedEmails: [],
      }),
    };

    const events = {
      record: jest.fn().mockResolvedValue([]),
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new ReviewRoundsService(
      prisma as never,
      transitions as never,
      events as never,
    );

    await service.confirmHandlingEditor(
      "round-2",
      {
        handlingEditorId: "editor-1",
      },
      {
        sub: "managing-editor-1",
        email: "managing.editor@example.org",
        sessionId: "session-1",
        permissions: [PERMISSIONS.manuscriptsAssignEditor],
        roleKeys: [ROLE_KEYS.managingEditor],
        activeRoleKey: ROLE_KEYS.managingEditor,
        journalIds: ["journal-1"],
      },
    );

    expect(transaction.editorAssignment.update).not.toHaveBeenCalled();
    expect(transaction.editorAssignment.create).not.toHaveBeenCalled();
    expect(transaction.manuscript.update).not.toHaveBeenCalled();

    expect(transaction.reviewRound.update).toHaveBeenCalledWith({
      where: {
        id: "round-2",
      },
      data: expect.objectContaining({
        confirmedHandlingEditorId: "editor-1",
        handlingEditorConfirmedById: "managing-editor-1",
        handlingEditorConfirmedAt: expect.any(Date),
      }),
    });

    expect(transaction.reviewerAssignment.findMany).toHaveBeenCalledWith({
      where: {
        reviewRoundId: "round-1",
        status: "COMPLETED",
        reviewSubmittedAt: {
          not: null,
        },
        invitationResponse: "ACCEPTED",
        confidentialityAgreementAccepted: true,
      },
      select: {
        id: true,
        reviewerId: true,
        reviewerName: true,
        invitationResponseAt: true,
        conflictOfInterestDeclaration: true,
        reviewer: {
          select: {
            id: true,
            userId: true,
            email: true,
            maximumActiveReviews: true,
          },
        },
      },
      orderBy: {
        createdAt: "asc",
      },
    });

    expect(transaction.reviewer.updateMany).toHaveBeenCalledTimes(2);

    expect(transaction.reviewerAssignment.create).toHaveBeenCalledTimes(2);

    expect(transaction.reviewerAssignment.create).toHaveBeenNthCalledWith(
      1,
      {
        data: expect.objectContaining({
          manuscriptId: "manuscript-1",
          versionId: "version-2",
          reviewRoundId: "round-2",
          reviewerId: "reviewer-1",
          reviewerName: "Reviewer One",
          handlingEditorId: "editor-1",
          status: "REVIEW_IN_PROGRESS",
          active: true,
          invitationResponse: "ACCEPTED",
          invitationSentAt: null,
          invitationResponseDueAt: null,
          confidentialityAgreementAccepted: true,
          reviewDueAt: expect.any(Date),
          sourceReviewerAssignmentId: "reviewer-assignment-old-1",
        }),
      },
    );

    expect(transaction.reviewerAssignment.create).toHaveBeenNthCalledWith(
      2,
      {
        data: expect.objectContaining({
          manuscriptId: "manuscript-1",
          versionId: "version-2",
          reviewRoundId: "round-2",
          reviewerId: "reviewer-2",
          reviewerName: "Reviewer Two",
          handlingEditorId: "editor-1",
          status: "REVIEW_IN_PROGRESS",
          active: true,
          invitationResponse: "ACCEPTED",
          invitationSentAt: null,
          invitationResponseDueAt: null,
          confidentialityAgreementAccepted: true,
          reviewDueAt: expect.any(Date),
          sourceReviewerAssignmentId: "reviewer-assignment-old-2",
        }),
      },
    );

    expect(events.record).toHaveBeenCalledTimes(2);

    expect(events.record).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        action: "workflow.reviewer_re_review_assigned",
        reviewRoundId: "round-2",
      }),
    );

    expect(transitions.apply).toHaveBeenCalledTimes(2);

    expect(transitions.apply).toHaveBeenNthCalledWith(
      1,
      transaction,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "CONFIRM_ROUND_HANDLING_EDITOR",
      }),
    );

    expect(transitions.apply).toHaveBeenNthCalledWith(
      2,
      transaction,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "START_REVIEW",
        metadata: expect.objectContaining({
          reviewRoundId: "round-2",
          reviewerContinuity: true,
        }),
      }),
    );

    expect(events.dispatch).toHaveBeenCalledWith([]);
  });
  it("allows the Editor-in-Chief to replace the proposed Handling Editor before confirmation", async () => {
    const transaction = {
      reviewRound: {
        findFirst: jest.fn().mockResolvedValue({
          id: "round-2",
          manuscriptId: "manuscript-1",
          versionId: "version-2",
          roundNumber: 2,
          requiredReviewCount: 2,
          status: "PREPARATION",
          sourceReviewRoundId: "round-1",
          proposedHandlingEditorId: "editor-1",
          handlingEditorConfirmedAt: null,
          manuscript: {
            id: "manuscript-1",
            journalId: "journal-1",
            status: "REVISION_SUBMITTED",
            deletedAt: null,
            journal: {
              defaultReviewDays: 30,
            },
          },
          version: {
            versionId: "26-JEA-0001-002",
          },
        }),
        update: jest.fn().mockResolvedValue({
          id: "round-2",
          confirmedHandlingEditorId: "editor-2",
        }),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue({
          id: "editor-2",
          fullName: "Handling Editor Two",
          email: "editor2@example.org",
        }),
      },
      editorAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: "assignment-1",
          manuscriptId: "manuscript-1",
          editorId: "editor-1",
          assignmentRole: "HANDLING_EDITOR",
          active: true,
        }),
        update: jest.fn().mockResolvedValue({}),
        create: jest.fn().mockResolvedValue({
          id: "assignment-2",
        }),
      },
      manuscript: {
        update: jest.fn().mockResolvedValue({}),
      },
      reviewerAssignment: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(transaction)),
    };

    const transitions = {
      apply: jest.fn().mockResolvedValue({
        recordedEmails: [],
      }),
    };

    const events = {
      record: jest.fn().mockResolvedValue([]),
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new ReviewRoundsService(
      prisma as never,
      transitions as never,
      events as never,
    );

    await service.confirmHandlingEditor(
      "round-2",
      {
        handlingEditorId: "editor-2",
        reason: "Better subject-matter fit for the revised manuscript.",
      },
      {
        sub: "editor-in-chief-1",
        email: "eic@example.org",
        sessionId: "session-1",
        permissions: [PERMISSIONS.manuscriptsAssignEditor],
        roleKeys: [ROLE_KEYS.editorInChief],
        activeRoleKey: ROLE_KEYS.editorInChief,
        journalIds: ["journal-1"],
      },
    );

    expect(transaction.editorAssignment.update).toHaveBeenCalledWith({
      where: {
        id: "assignment-1",
      },
      data: expect.objectContaining({
        active: false,
        endedAt: expect.any(Date),
        notes: "Better subject-matter fit for the revised manuscript.",
      }),
    });

    expect(transaction.editorAssignment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        manuscriptId: "manuscript-1",
        editorId: "editor-2",
        assignmentRole: "HANDLING_EDITOR",
        assignedById: "editor-in-chief-1",
      }),
    });

    expect(transaction.manuscript.update).toHaveBeenCalledWith({
      where: {
        id: "manuscript-1",
      },
      data: {
        handlingEditorId: "editor-2",
        updatedById: "editor-in-chief-1",
      },
    });

    expect(transaction.reviewRound.update).toHaveBeenCalledWith({
      where: {
        id: "round-2",
      },
      data: expect.objectContaining({
        confirmedHandlingEditorId: "editor-2",
        handlingEditorConfirmedById: "editor-in-chief-1",
        handlingEditorConfirmedAt: expect.any(Date),
      }),
    });

    expect(transaction.reviewerAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          reviewRoundId: "round-1",
          status: "COMPLETED",
        }),
      }),
    );

    expect(transaction.reviewerAssignment.create).not.toHaveBeenCalled();
  });
  it("does not allow a Handling Editor to confirm the Handling Editor for a revision round", async () => {
    const service = new ReviewRoundsService(
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.confirmHandlingEditor(
        "round-2",
        {
          handlingEditorId: "editor-1",
        },
        handlingEditor,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("continues a submitted revision automatically with the same Handling Editor and Reviewers", async () => {
    const previousAssignments = [
      {
        id: "reviewer-assignment-old-1",
        reviewerId: "reviewer-1",
        reviewerName: "Reviewer One",
        invitationResponseAt: new Date("2026-08-01T10:00:00.000Z"),
        conflictOfInterestDeclaration: "NONE",
        reviewer: {
          id: "reviewer-1",
          userId: "reviewer-user-1",
          email: "reviewer1@example.org",
          maximumActiveReviews: 5,
        },
      },
      {
        id: "reviewer-assignment-old-2",
        reviewerId: "reviewer-2",
        reviewerName: "Reviewer Two",
        invitationResponseAt: new Date("2026-08-01T10:00:00.000Z"),
        conflictOfInterestDeclaration: "NONE",
        reviewer: {
          id: "reviewer-2",
          userId: "reviewer-user-2",
          email: "reviewer2@example.org",
          maximumActiveReviews: 5,
        },
      },
    ];

    const transaction = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
          title: "Revised Manuscript",
          currentVersionId: "version-2",
          handlingEditorId: "editor-1",
          journalId: "journal-1",
          journal: {
            defaultReviewDays: 30,
          },
          currentVersion: {
            versionId: "26-JEA-0001-002",
          },
        }),
      },

      reviewRound: {
        findFirst: jest.fn().mockImplementation(({ where }) => {
          if (where?.versionId === "version-2") {
            return Promise.resolve(null);
          }

          return Promise.resolve({
            id: "round-1",
            roundNumber: 1,
            requiredReviewCount: 2,
            confirmedHandlingEditorId: "editor-1",
            proposedHandlingEditorId: "editor-1",
          });
        }),

        create: jest.fn().mockResolvedValue({
          id: "round-2",
          manuscriptId: "manuscript-1",
          versionId: "version-2",
          roundNumber: 2,
          requiredReviewCount: 2,
          sourceReviewRoundId: "round-1",
          confirmedHandlingEditorId: "editor-1",
          version: {
            versionId: "26-JEA-0001-002",
          },
        }),
      },

      reviewerAssignment: {
        findMany: jest.fn().mockResolvedValue(previousAssignments),
        create: jest
          .fn()
          .mockResolvedValueOnce({
            id: "new-assignment-1",
            assignmentId: "26-JEA-0001-002-REV01",
          })
          .mockResolvedValueOnce({
            id: "new-assignment-2",
            assignmentId: "26-JEA-0001-002-REV02",
          }),
      },

      reviewer: {
        updateMany: jest.fn().mockResolvedValue({
          count: 1,
        }),
      },

      user: {
        findUnique: jest.fn(),
      },
    };

    const transitions = {
      applySystemRevisionContinuity: jest.fn().mockResolvedValue({
        manuscript: {
          id: "manuscript-1",
          status: "UNDER_REVIEW",
          currentVersionId: "version-2",
        },
        recordedEmails: [],
      }),
    };

    const events = {
      record: jest.fn().mockResolvedValue([]),
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new ReviewRoundsService(
      {} as never,
      transitions as never,
      events as never,
    );

    const before = Date.now();

    const result = await service.continueRevisionAutomatically(
      transaction as never,
      "manuscript-1",
      {
        sub: "author-1",
        email: "author@example.org",
        sessionId: "author-session-1",
        permissions: [],
        roleKeys: [ROLE_KEYS.author],
        activeRoleKey: ROLE_KEYS.author,
        journalIds: ["journal-1"],
      },
    );

    const after = Date.now();

    expect(transaction.reviewRound.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          manuscriptId: "manuscript-1",
          versionId: "version-2",
          roundNumber: 2,
          requiredReviewCount: 2,
          sourceReviewRoundId: "round-1",
          proposedHandlingEditorId: "editor-1",
          confirmedHandlingEditorId: "editor-1",
          handlingEditorConfirmedById: null,
          handlingEditorConfirmedAt: expect.any(Date),
        }),
      }),
    );

    expect(
      transaction.reviewerAssignment.findMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          reviewRoundId: "round-1",
          status: "COMPLETED",
          invitationResponse: "ACCEPTED",
          confidentialityAgreementAccepted: true,
        }),
      }),
    );

    expect(transaction.reviewer.updateMany).toHaveBeenCalledTimes(2);
    expect(transaction.reviewerAssignment.create).toHaveBeenCalledTimes(2);

    expect(
      transaction.reviewerAssignment.create,
    ).toHaveBeenNthCalledWith(
      1,
      {
        data: expect.objectContaining({
          assignmentId: "26-JEA-0001-002-REV01",
          manuscriptId: "manuscript-1",
          versionId: "version-2",
          reviewRoundId: "round-2",
          reviewerId: "reviewer-1",
          reviewerName: "Reviewer One",
          handlingEditorId: "editor-1",
          status: "REVIEW_IN_PROGRESS",
          active: true,
          invitationResponse: "ACCEPTED",
          invitationSentAt: null,
          invitationResponseDueAt: null,
          invitationTokenHash: null,
          confidentialityAgreementAccepted: true,
          sourceReviewerAssignmentId: "reviewer-assignment-old-1",
          reviewDueAt: expect.any(Date),
        }),
      },
    );

    expect(
      transaction.reviewerAssignment.create,
    ).toHaveBeenNthCalledWith(
      2,
      {
        data: expect.objectContaining({
          assignmentId: "26-JEA-0001-002-REV02",
          manuscriptId: "manuscript-1",
          versionId: "version-2",
          reviewRoundId: "round-2",
          reviewerId: "reviewer-2",
          reviewerName: "Reviewer Two",
          handlingEditorId: "editor-1",
          status: "REVIEW_IN_PROGRESS",
          active: true,
          invitationResponse: "ACCEPTED",
          invitationSentAt: null,
          invitationResponseDueAt: null,
          invitationTokenHash: null,
          confidentialityAgreementAccepted: true,
          sourceReviewerAssignmentId: "reviewer-assignment-old-2",
          reviewDueAt: expect.any(Date),
        }),
      },
    );

    const firstAssignmentCall =
      transaction.reviewerAssignment.create.mock.calls[0][0];

    const reviewDueAt =
      firstAssignmentCall.data.reviewDueAt as Date;

    const thirtyDaysMs =
      30 * 24 * 60 * 60 * 1000;

    expect(reviewDueAt.getTime()).toBeGreaterThanOrEqual(
      before + thirtyDaysMs,
    );

    expect(reviewDueAt.getTime()).toBeLessThanOrEqual(
      after + thirtyDaysMs,
    );

    expect(events.record).toHaveBeenCalledTimes(2);

    expect(events.record).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        actor: null,
        action: "workflow.reviewer_re_review_assigned",
        reviewRoundId: "round-2",
        metadata: expect.objectContaining({
          automaticContinuity: true,
          triggeredByUserId: "author-1",
        }),
      }),
    );

    expect(
      transitions.applySystemRevisionContinuity,
    ).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        reviewRoundId: "round-2",
        metadata: expect.objectContaining({
          automaticContinuity: true,
          triggeredByUserId: "author-1",
          sourceReviewRoundId: "round-1",
          handlingEditorId: "editor-1",
          continuedReviewerCount: 2,
          requiredReviewCount: 2,
        }),
      }),
    );

    expect(transaction.user.findUnique).not.toHaveBeenCalled();

    expect(result.continuedReviewerCount).toBe(2);
    expect(result.round.id).toBe("round-2");
  });

  it("keeps the revision in Reviewer selection when only one of two previous Reviewers can continue", async () => {
    const previousAssignments = [
      {
        id: "reviewer-assignment-old-1",
        reviewerId: "reviewer-1",
        reviewerName: "Reviewer One",
        invitationResponseAt: new Date("2026-08-01T10:00:00.000Z"),
        conflictOfInterestDeclaration: "NONE",
        reviewer: {
          id: "reviewer-1",
          userId: "reviewer-user-1",
          email: "reviewer1@example.org",
          maximumActiveReviews: 5,
        },
      },
      {
        id: "reviewer-assignment-old-2",
        reviewerId: "reviewer-2",
        reviewerName: "Reviewer Two",
        invitationResponseAt: new Date("2026-08-01T10:00:00.000Z"),
        conflictOfInterestDeclaration: "NONE",
        reviewer: {
          id: "reviewer-2",
          userId: "reviewer-user-2",
          email: "reviewer2@example.org",
          maximumActiveReviews: 5,
        },
      },
    ];

    const transaction = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
          title: "Revised Manuscript",
          currentVersionId: "version-2",
          handlingEditorId: "editor-1",
          journalId: "journal-1",
          journal: {
            defaultReviewDays: 30,
          },
          currentVersion: {
            versionId: "26-JEA-0001-002",
          },
        }),
      },

      reviewRound: {
        findFirst: jest.fn().mockImplementation(({ where }) => {
          if (where?.versionId === "version-2") {
            return Promise.resolve(null);
          }

          return Promise.resolve({
            id: "round-1",
            roundNumber: 1,
            requiredReviewCount: 2,
            confirmedHandlingEditorId: "editor-1",
            proposedHandlingEditorId: "editor-1",
          });
        }),

        create: jest.fn().mockResolvedValue({
          id: "round-2",
          manuscriptId: "manuscript-1",
          versionId: "version-2",
          roundNumber: 2,
          requiredReviewCount: 2,
          sourceReviewRoundId: "round-1",
          confirmedHandlingEditorId: "editor-1",
          version: {
            versionId: "26-JEA-0001-002",
          },
        }),
      },

      reviewerAssignment: {
        findMany: jest.fn().mockResolvedValue(previousAssignments),

        create: jest.fn().mockResolvedValue({
          id: "new-assignment-1",
          assignmentId: "26-JEA-0001-002-REV01",
        }),
      },

      reviewer: {
        updateMany: jest
          .fn()
          .mockResolvedValueOnce({
            count: 1,
          })
          .mockResolvedValueOnce({
            count: 0,
          }),
      },

      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: "editor-1",
          email: "editor@example.org",
        }),
      },
    };

    const transitions = {
      applySystemRevisionContinuity: jest.fn().mockResolvedValue({
        manuscript: {
          id: "manuscript-1",
          status: "REVIEWER_SELECTION",
          currentVersionId: "version-2",
        },
        recordedEmails: [],
      }),
    };

    const events = {
      record: jest.fn().mockResolvedValue([]),
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new ReviewRoundsService(
      {} as never,
      transitions as never,
      events as never,
    );

    const result = await service.continueRevisionAutomatically(
      transaction as never,
      "manuscript-1",
      {
        sub: "author-1",
        email: "author@example.org",
        sessionId: "author-session-1",
        permissions: [],
        roleKeys: [ROLE_KEYS.author],
        activeRoleKey: ROLE_KEYS.author,
        journalIds: ["journal-1"],
      },
    );

    expect(transaction.reviewer.updateMany).toHaveBeenCalledTimes(2);

    expect(
      transaction.reviewerAssignment.create,
    ).toHaveBeenCalledTimes(1);

    expect(
      transaction.reviewerAssignment.create,
    ).toHaveBeenCalledWith({
      data: expect.objectContaining({
        reviewerId: "reviewer-1",
        reviewerName: "Reviewer One",
        status: "REVIEW_IN_PROGRESS",
        active: true,
        invitationResponse: "ACCEPTED",
        invitationSentAt: null,
        invitationResponseDueAt: null,
        sourceReviewerAssignmentId: "reviewer-assignment-old-1",
      }),
    });

    expect(
      transitions.applySystemRevisionContinuity,
    ).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        reviewRoundId: "round-2",
        metadata: expect.objectContaining({
          automaticContinuity: true,
          continuedReviewerCount: 1,
          requiredReviewCount: 2,
          handlingEditorId: "editor-1",
        }),
      }),
    );

    expect(transaction.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: "editor-1",
      },
      select: {
        id: true,
        email: true,
      },
    });

    expect(events.record).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        actor: null,
        action: "workflow.reviewer_selection_required",
        entityType: "ReviewRound",
        entityId: "round-2",
        reviewRoundId: "round-2",
        newValues: {
          continuedReviewerCount: 1,
          requiredReviewCount: 2,
        },
        recipients: [
          {
            userId: "editor-1",
            email: "editor@example.org",
            recipientType: "EDITOR",
          },
        ],
      }),
    );

    expect(result.continuedReviewerCount).toBe(1);
    expect(result.round.id).toBe("round-2");
  });
});



