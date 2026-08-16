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
});
