import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { ReviewerAssignmentsService } from "./reviewer-assignments.service";

const handlingEditor = {
  sub: "editor-1",
  email: "editor@example.org",
  sessionId: "session-1",
  permissions: [
    PERMISSIONS.reviewersInvite,
    PERMISSIONS.manuscriptsReadAssigned,
  ],
  roleKeys: [ROLE_KEYS.handlingEditor],
  activeRoleKey: ROLE_KEYS.handlingEditor,
  journalIds: ["journal-1"],
};

const round = {
  id: "round-1",
  roundNumber: 1,
  requiredReviewCount: 2,
  versionId: "version-1",
  version: { versionId: "26-JEA-0001-001" },
  manuscript: {
    id: "manuscript-1",
    manuscriptId: "26-JEA-0001",
    journalId: "journal-1",
    createdById: "author-user",
    status: "REVIEWER_SELECTION",
    journal: {
      defaultInvitationResponseDays: 7,
      defaultReviewDays: 21,
    },
    authors: [
      {
        author: {
          userId: "author-user",
          email: "author@example.org",
        },
      },
    ],
  },
};

describe("ReviewerAssignmentsService authorization", () => {
  it("rejects assigning a manuscript author as its reviewer", async () => {
    const tx = {
      reviewRound: { findFirst: jest.fn().mockResolvedValue(round) },
      manuscriptVersionFile: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      reviewer: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "reviewer-1",
            userId: "author-user",
            email: "author@example.org",
            name: "Conflicted Author",
            active: true,
            blacklisted: false,
          },
        ]),
      },
      reviewerAssignment: {
        findMany: jest.fn(),
        create: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback) => callback(tx)),
    };
    const service = new ReviewerAssignmentsService(
      prisma as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.invite(
        {
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          reviewerId: "reviewer-1",
        },
        handlingEditor,
      ),
    ).rejects.toThrow(
      new BadRequestException(
        "Reviewer cannot review a manuscript they authored",
      ),
    );
    expect(tx.reviewerAssignment.create).not.toHaveBeenCalled();
  });

  it("requires the active Handling Editor workspace for invitations", async () => {
    const service = new ReviewerAssignmentsService(
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.invite(
        {
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          reviewerId: "reviewer-1",
        },
        { ...handlingEditor, activeRoleKey: ROLE_KEYS.managingEditor },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("starts review when the required acceptance threshold is reached", async () => {
    const tx = {
      $executeRaw: jest.fn(),
      reviewerAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: "assignment-2",
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          reviewerId: "reviewer-2",
          reviewer: {
            id: "reviewer-2",
            maximumActiveReviews: 3,
          },
          status: "INVITATION_SENT",
          invitationResponseDueAt: new Date(Date.now() + 86_400_000),
          reviewRound: {
            id: "round-1",
            roundNumber: 1,
            requiredReviewCount: 2,
          },
          manuscript: {
            id: "manuscript-1",
            manuscriptId: "26-JEA-0001",
            status: "REVIEWERS_INVITED",
            handlingEditorId: "editor-1",
            journal: {
              defaultReviewDays: 21,
            },
          },
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValue(2),
      },
      reviewer: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: "editor-1",
          email: "editor@example.org",
        }),
      },
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    const transitions = {
      apply: jest.fn().mockResolvedValue({ recordedEmails: [] }),
    };
    const events = {
      record: jest.fn().mockResolvedValue([]),
      dispatch: jest.fn(),
    };
    const service = new ReviewerAssignmentsService(
      prisma as never,
      transitions as never,
      events as never,
    );

    await service.respond(
      "assignment-2",
      {
        response: "ACCEPTED",
        confidentialityAgreementAccepted: true,
        conflictOfInterestDeclaration: "No conflict of interest.",
      },
      {
        ...handlingEditor,
        sub: "reviewer-user",
        activeRoleKey: ROLE_KEYS.reviewer,
        roleKeys: [ROLE_KEYS.reviewer],
      },
    );

    expect(transitions.apply).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "START_REVIEW",
      }),
    );
    expect(tx.reviewerAssignment.updateMany).toHaveBeenCalledWith({
      where: {
        reviewRoundId: "round-1",
        active: true,
        invitationResponse: "ACCEPTED",
      },
      data: { status: "REVIEW_IN_PROGRESS" },
    });
  });

  it("does not increment workload for a concurrently answered invitation", async () => {
    const assignment = {
      id: "assignment-2",
      manuscriptId: "manuscript-1",
      versionId: "version-1",
      reviewerId: "reviewer-2",
      status: "INVITATION_SENT",
      invitationResponse: "NO_RESPONSE",
      invitationResponseDueAt: new Date(Date.now() + 86_400_000),
      reviewer: { id: "reviewer-2", maximumActiveReviews: 3 },
      reviewRound: { id: "round-1", roundNumber: 1, requiredReviewCount: 2 },
      manuscript: {
        id: "manuscript-1",
        manuscriptId: "26-JEA-0001",
        status: "REVIEWERS_INVITED",
        handlingEditorId: "editor-1",
        journal: {
          defaultReviewDays: 21,
        },
      },
    };
    const tx = {
      $executeRaw: jest.fn(),
      reviewerAssignment: {
        findFirst: jest.fn().mockResolvedValue(assignment),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      reviewer: { updateMany: jest.fn() },
    };
    const service = new ReviewerAssignmentsService(
      { $transaction: jest.fn((callback) => callback(tx)) } as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.respond(
        "assignment-2",
        {
          response: "ACCEPTED",
          confidentialityAgreementAccepted: true,
          conflictOfInterestDeclaration: "No conflict.",
        },
        {
          ...handlingEditor,
          sub: "reviewer-user",
          activeRoleKey: ROLE_KEYS.reviewer,
        },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.reviewer.updateMany).not.toHaveBeenCalled();
  });
  it("reuses a preselected DRAFT assignment instead of creating a duplicate", async () => {
    const draftAssignment = {
      id: "draft-assignment-1",
      assignmentId: "26-JEA-0001-002-R01",
      manuscriptId: "manuscript-1",
      versionId: "version-2",
      reviewRoundId: "round-2",
      reviewerId: "reviewer-1",
      reviewerName: "Reviewer One",
      handlingEditorId: "editor-1",
      status: "DRAFT",
      active: false,
    };

    const activatedAssignment = {
      ...draftAssignment,
      status: "INVITATION_SENT",
      active: true,
      invitationSentAt: new Date(),
      invitationResponseDueAt: new Date(Date.now() + 7 * 86_400_000),
      reviewDueAt: new Date(Date.now() + 21 * 86_400_000),
    };

    const revisionRound = {
      id: "round-2",
      roundNumber: 2,
      requiredReviewCount: 2,
      versionId: "version-2",
      version: {
        id: "version-2",
        versionId: "26-JEA-0001-002",
      },
      manuscript: {
        id: "manuscript-1",
        manuscriptId: "26-JEA-0001",
        journalId: "journal-1",
        createdById: "author-user",
        status: "REVIEWER_SELECTION",
        journal: {
          defaultInvitationResponseDays: 7,
          defaultReviewDays: 21,
        },
        authors: [
          {
            author: {
              userId: "author-user",
              email: "author@example.org",
            },
          },
        ],
      },
    };

    const tx = {
      reviewRound: {
        findFirst: jest.fn().mockResolvedValue(revisionRound),
      },
      manuscriptVersionFile: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      reviewer: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "reviewer-1",
            userId: "reviewer-user-1",
            email: "reviewer1@example.org",
            name: "Reviewer One",
            active: true,
            blacklisted: false,
          },
        ]),
      },
      reviewerAssignment: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([draftAssignment]),
        update: jest.fn().mockResolvedValue(activatedAssignment),
        create: jest.fn(),
        count: jest.fn().mockResolvedValue(1),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(tx)),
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

    const service = new ReviewerAssignmentsService(
      prisma as never,
      transitions as never,
      events as never,
    );

    const result = await service.inviteMany(
      {
        manuscriptId: "manuscript-1",
        versionId: "version-2",
        reviewRoundId: "round-2",
        reviewerIds: ["reviewer-1"],
      },
      handlingEditor,
    );

    expect(tx.reviewerAssignment.update).toHaveBeenCalledWith({
      where: {
        id: "draft-assignment-1",
      },
      data: expect.objectContaining({
        active: true,
        status: "INVITATION_SENT",
        invitationSentAt: expect.any(Date),
        invitationResponseDueAt: expect.any(Date),
        reviewDueAt: expect.any(Date),
        invitationTokenHash: expect.any(String),
      }),
    });

    expect(tx.reviewerAssignment.create).not.toHaveBeenCalled();

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(activatedAssignment);
  });

  it("replaces a preselected DRAFT with another DRAFT without sending an invitation", async () => {
    const previousDraft = {
      id: "draft-assignment-1",
      assignmentId: "26-JEA-0001-002-R01",
      manuscriptId: "manuscript-1",
      versionId: "version-2",
      reviewerId: "reviewer-1",
      reviewerName: "Reviewer One",
      handlingEditorId: "editor-1",
      status: "DRAFT",
      active: false,
      invitationResponse: "NO_RESPONSE",
      reviewRound: {
        id: "round-2",
        roundNumber: 2,
        requiredReviewCount: 2,
        versionId: "version-2",
        version: {
          versionId: "26-JEA-0001-002",
        },
        manuscript: {
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
          journalId: "journal-1",
          createdById: "author-user",
          status: "REVIEWER_SELECTION",
          journal: {
            defaultInvitationResponseDays: 7,
            defaultReviewDays: 21,
          },
          authors: [
            {
              author: {
                userId: "author-user",
                email: "author@example.org",
              },
            },
          ],
        },
      },
    };

    const replacementDraft = {
      id: "draft-assignment-2",
      assignmentId: "26-JEA-0001-002-R02",
      manuscriptId: "manuscript-1",
      versionId: "version-2",
      reviewRoundId: "round-2",
      reviewerId: "reviewer-2",
      reviewerName: "Reviewer Two",
      handlingEditorId: "editor-1",
      status: "DRAFT",
      active: false,
      replacementForId: "draft-assignment-1",
    };

    const tx = {
      reviewerAssignment: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(previousDraft)
          .mockResolvedValueOnce(null),
        update: jest.fn().mockResolvedValue({
          ...previousDraft,
          status: "CANCELLED",
          active: false,
        }),
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn().mockResolvedValue(replacementDraft),
      },
      reviewer: {
        findFirst: jest.fn().mockResolvedValue({
          id: "reviewer-2",
          userId: "reviewer-user-2",
          email: "reviewer2@example.org",
          name: "Reviewer Two",
          active: true,
          blacklisted: false,
        }),
        update: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(tx)),
    };

    const transitions = {
      apply: jest.fn(),
    };

    const events = {
      record: jest.fn().mockResolvedValue([]),
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new ReviewerAssignmentsService(
      prisma as never,
      transitions as never,
      events as never,
    );

    const result = await service.replace(
      "draft-assignment-1",
      {
        reviewerId: "reviewer-2",
        reason: "A different Reviewer is preferred for the revised manuscript.",
      },
      handlingEditor,
    );

    expect(tx.reviewerAssignment.update).toHaveBeenCalledWith({
      where: {
        id: "draft-assignment-1",
      },
      data: expect.objectContaining({
        active: false,
        status: "CANCELLED",
        cancelledAt: expect.any(Date),
        declineReason:
          "A different Reviewer is preferred for the revised manuscript.",
      }),
    });

    expect(tx.reviewerAssignment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        manuscriptId: "manuscript-1",
        versionId: "version-2",
        reviewRoundId: "round-2",
        reviewerId: "reviewer-2",
        reviewerName: "Reviewer Two",
        handlingEditorId: "editor-1",
        status: "DRAFT",
        active: false,
        replacementForId: "draft-assignment-1",
      }),
    });

    const createData = tx.reviewerAssignment.create.mock.calls[0][0].data;

    expect(createData.invitationSentAt).toBeUndefined();
    expect(createData.invitationResponseDueAt).toBeUndefined();
    expect(createData.reviewDueAt).toBeUndefined();
    expect(createData.invitationTokenHash).toBeUndefined();

    expect(events.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: "workflow.reviewer_preselection_replaced",
        recipients: [],
      }),
    );

    expect(result).toEqual(replacementDraft);
  });
  it("confirms the final Reviewer set by reusing kept drafts, cancelling unused drafts, and creating new assignments", async () => {
    const draftA = {
      id: "draft-a",
      assignmentId: "26-JEA-0001-002-R01",
      manuscriptId: "manuscript-1",
      versionId: "version-2",
      reviewRoundId: "round-2",
      reviewerId: "reviewer-a",
      reviewerName: "Reviewer A",
      handlingEditorId: "editor-1",
      status: "DRAFT",
      active: false,
    };

    const draftB = {
      id: "draft-b",
      assignmentId: "26-JEA-0001-002-R02",
      manuscriptId: "manuscript-1",
      versionId: "version-2",
      reviewRoundId: "round-2",
      reviewerId: "reviewer-b",
      reviewerName: "Reviewer B",
      handlingEditorId: "editor-1",
      status: "DRAFT",
      active: false,
    };

    const activatedA = {
      ...draftA,
      status: "INVITATION_SENT",
      active: true,
      invitationSentAt: new Date(),
      invitationResponseDueAt: new Date(Date.now() + 7 * 86_400_000),
      reviewDueAt: new Date(Date.now() + 21 * 86_400_000),
    };

    const createdC = {
      id: "assignment-c",
      assignmentId: "26-JEA-0001-002-R03",
      manuscriptId: "manuscript-1",
      versionId: "version-2",
      reviewRoundId: "round-2",
      reviewerId: "reviewer-c",
      reviewerName: "Reviewer C",
      handlingEditorId: "editor-1",
      status: "INVITATION_SENT",
      active: true,
      invitationSentAt: new Date(),
      invitationResponseDueAt: new Date(Date.now() + 7 * 86_400_000),
      reviewDueAt: new Date(Date.now() + 21 * 86_400_000),
    };

    const revisionRound = {
      id: "round-2",
      roundNumber: 2,
      requiredReviewCount: 2,
      versionId: "version-2",
      version: {
        versionId: "26-JEA-0001-002",
      },
      manuscript: {
        id: "manuscript-1",
        manuscriptId: "26-JEA-0001",
        journalId: "journal-1",
        createdById: "author-user",
        status: "REVIEWER_SELECTION",
        journal: {
          defaultInvitationResponseDays: 7,
          defaultReviewDays: 21,
        },
        authors: [
          {
            author: {
              userId: "author-user",
              email: "author@example.org",
            },
          },
        ],
      },
    };

    const tx = {
      reviewRound: {
        findFirst: jest.fn().mockResolvedValue(revisionRound),
      },
      reviewer: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "reviewer-a",
            userId: "reviewer-user-a",
            email: "a@example.org",
            name: "Reviewer A",
            active: true,
            blacklisted: false,
          },
          {
            id: "reviewer-c",
            userId: "reviewer-user-c",
            email: "c@example.org",
            name: "Reviewer C",
            active: true,
            blacklisted: false,
          },
        ]),
      },
      reviewerAssignment: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([draftA, draftB]),
        update: jest.fn().mockResolvedValue(activatedA),
        create: jest.fn().mockResolvedValue(createdC),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(2),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(tx)),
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

    const service = new ReviewerAssignmentsService(
      prisma as never,
      transitions as never,
      events as never,
    );

    const result = await service.confirmReviewerSet(
      {
        manuscriptId: "manuscript-1",
        versionId: "version-2",
        reviewRoundId: "round-2",
        reviewerIds: ["reviewer-a", "reviewer-c"],
      },
      handlingEditor,
    );

    expect(tx.reviewerAssignment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "draft-a",
        },
        data: expect.objectContaining({
          active: true,
          status: "INVITATION_SENT",
        }),
      }),
    );

    expect(tx.reviewerAssignment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        reviewerId: "reviewer-c",
        reviewRoundId: "round-2",
        handlingEditorId: "editor-1",
        status: "INVITATION_SENT",
      }),
    });

    expect(tx.reviewerAssignment.updateMany).toHaveBeenCalledWith({
      where: {
        id: {
          in: ["draft-b"],
        },
        status: "DRAFT",
        active: false,
      },
      data: {
        status: "CANCELLED",
        cancelledAt: expect.any(Date),
        notes:
          "Removed from the final Reviewer set before invitations were sent.",
      },
    });

    expect(transitions.apply).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "SEND_REVIEWER_INVITATIONS",
        metadata: {
          reviewRoundId: "round-2",
        },
      }),
    );

    expect(result).toHaveLength(2);
  });
  it("reuses an already active selected Reviewer without creating or sending another invitation", async () => {
    const activeAssignment = {
      id: "active-assignment-a",
      assignmentId: "26-JEA-0001-002-R01",
      manuscriptId: "manuscript-1",
      versionId: "version-2",
      reviewRoundId: "round-2",
      reviewerId: "reviewer-a",
      reviewerName: "Reviewer A",
      handlingEditorId: "editor-1",
      status: "INVITATION_SENT",
      active: true,
    };

    const draftB = {
      id: "draft-b",
      assignmentId: "26-JEA-0001-002-R02",
      manuscriptId: "manuscript-1",
      versionId: "version-2",
      reviewRoundId: "round-2",
      reviewerId: "reviewer-b",
      reviewerName: "Reviewer B",
      handlingEditorId: "editor-1",
      status: "DRAFT",
      active: false,
    };

    const activatedB = {
      ...draftB,
      status: "INVITATION_SENT",
      active: true,
      invitationSentAt: new Date(),
      invitationResponseDueAt: new Date(Date.now() + 7 * 86_400_000),
      reviewDueAt: new Date(Date.now() + 21 * 86_400_000),
    };

    const revisionRound = {
      id: "round-2",
      roundNumber: 2,
      requiredReviewCount: 2,
      versionId: "version-2",
      version: {
        versionId: "26-JEA-0001-002",
      },
      manuscript: {
        id: "manuscript-1",
        manuscriptId: "26-JEA-0001",
        journalId: "journal-1",
        createdById: "author-user",
        status: "REVIEWER_SELECTION",
        journal: {
          defaultInvitationResponseDays: 7,
          defaultReviewDays: 21,
        },
        authors: [
          {
            author: {
              userId: "author-user",
              email: "author@example.org",
            },
          },
        ],
      },
    };

    const tx = {
      reviewRound: {
        findFirst: jest.fn().mockResolvedValue(revisionRound),
      },
      reviewer: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "reviewer-a",
            userId: "reviewer-user-a",
            email: "a@example.org",
            name: "Reviewer A",
            active: true,
            blacklisted: false,
          },
          {
            id: "reviewer-b",
            userId: "reviewer-user-b",
            email: "b@example.org",
            name: "Reviewer B",
            active: true,
            blacklisted: false,
          },
        ]),
      },
      reviewerAssignment: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([activeAssignment])
          .mockResolvedValueOnce([draftB]),
        update: jest.fn().mockResolvedValue(activatedB),
        create: jest.fn(),
        updateMany: jest.fn(),
        count: jest
          .fn()
          .mockResolvedValueOnce(1)
          .mockResolvedValueOnce(2)
          .mockResolvedValueOnce(0),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(tx)),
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

    const service = new ReviewerAssignmentsService(
      prisma as never,
      transitions as never,
      events as never,
    );

    const result = await service.confirmReviewerSet(
      {
        manuscriptId: "manuscript-1",
        versionId: "version-2",
        reviewRoundId: "round-2",
        reviewerIds: ["reviewer-a", "reviewer-b"],
      },
      handlingEditor,
    );

    expect(tx.reviewerAssignment.create).not.toHaveBeenCalled();

    expect(tx.reviewerAssignment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "draft-b",
        },
        data: expect.objectContaining({
          active: true,
          status: "INVITATION_SENT",
        }),
      }),
    );

    expect(events.record).toHaveBeenCalledTimes(1);

    expect(events.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: "workflow.reviewer_invited",
        entityId: "draft-b",
        newValues: expect.objectContaining({
          reviewerId: "reviewer-b",
        }),
      }),
    );

    expect(tx.reviewerAssignment.updateMany).toHaveBeenCalledWith({
      where: {
        reviewRoundId: "round-2",
        active: true,
        status: {
          in: ["INVITATION_PENDING", "INVITATION_SENT"],
        },
        invitationResponse: "NO_RESPONSE",
        invitationResponseDueAt: {
          lt: expect.any(Date),
        },
      },
      data: {
        status: "NO_RESPONSE",
        active: false,
        declineReason: "Invitation expired without a response.",
      },
    });

    expect(transitions.apply).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "SEND_REVIEWER_INVITATIONS",
        metadata: {
          reviewRoundId: "round-2",
        },
      }),
    );

    expect(result).toEqual([activeAssignment, activatedB]);
  });
});
