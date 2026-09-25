import { ROLE_KEYS } from "@jms/shared";
import { EditorialRecommendationsService } from "./editorial-recommendations.service";

const handlingEditor = {
  sub: "handling-editor-1",
  email: "handling.editor@example.org",
  sessionId: "session-1",
  permissions: ["decisions.recommend"],
  roleKeys: [ROLE_KEYS.handlingEditor],
  activeRoleKey: ROLE_KEYS.handlingEditor,
  journalIds: ["journal-1"],
};

const managingEditor = {
  sub: "managing-editor-1",
  email: "managing.editor@example.org",
  sessionId: "session-2",
  permissions: ["decisions.approve"],
  roleKeys: [ROLE_KEYS.managingEditor],
  activeRoleKey: ROLE_KEYS.managingEditor,
  journalIds: ["journal-1"],
};

describe("EditorialRecommendationsService initial editorial review", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("starts the initial editorial review for the active Handling Editor", async () => {
    const transaction = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
        }),
      },
      editorAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: "assignment-1",
          manuscriptId: "manuscript-1",
          editorId: "handling-editor-1",
          assignmentRole: "HANDLING_EDITOR",
          active: true,
          initialReviewStartedAt: null,
        }),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: "assignment-1",
            ...data,
          }),
        ),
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
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new EditorialRecommendationsService(
      prisma as never,
      transitions as never,
      events as never,
    );

    await service.startInitialReview(
      "manuscript-1",
      handlingEditor as never,
    );

    expect(transaction.manuscript.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "manuscript-1",
          status: "EDITOR_ASSIGNED",
          editorAssignments: {
            some: {
              editorId: "handling-editor-1",
              assignmentRole: "HANDLING_EDITOR",
              active: true,
            },
          },
        }),
      }),
    );

    expect(transaction.editorAssignment.update).toHaveBeenCalledWith({
      where: {
        id: "assignment-1",
      },
      data: {
        initialReviewStartedAt: expect.any(Date),
      },
    });

    expect(transitions.apply).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "START_INITIAL_EDITORIAL_REVIEW",
        actor: handlingEditor,
      }),
    );

    expect(events.dispatch).toHaveBeenCalledWith([]);
  });

  it("records a Handling Editor pre-review rejection recommendation", async () => {
    const transaction = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
        }),
      },
      editorAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: "assignment-1",
          manuscriptId: "manuscript-1",
          editorId: "handling-editor-1",
          assignmentRole: "HANDLING_EDITOR",
          active: true,
          initialEditorialRecommendedAt: null,
        }),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: "assignment-1",
            ...data,
          }),
        ),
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
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new EditorialRecommendationsService(
      prisma as never,
      transitions as never,
      events as never,
    );

    await service.recommendPreReviewReject(
      "manuscript-1",
      "The manuscript is outside the appropriate scientific standard.",
      handlingEditor as never,
    );

    expect(transaction.manuscript.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "manuscript-1",
          status: "UNDER_INITIAL_EDITORIAL_REVIEW",
        }),
      }),
    );

    expect(transaction.editorAssignment.update).toHaveBeenCalledWith({
      where: {
        id: "assignment-1",
      },
      data: {
        initialEditorialRecommendation: "REJECT",
        initialEditorialRationale:
          "The manuscript is outside the appropriate scientific standard.",
        initialEditorialRecommendedAt: expect.any(Date),
      },
    });

    expect(transitions.apply).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "RECOMMEND_PRE_REVIEW_REJECT",
        actor: handlingEditor,
        metadata: expect.objectContaining({
          editorAssignmentId: "assignment-1",
          recommendation: "REJECT",
        }),
      }),
    );

    expect(events.dispatch).toHaveBeenCalledWith([]);
  });

  it("allows the Managing Editor to override a pre-review rejection recommendation", async () => {
    const transaction = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
        }),
      },
      editorAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: "assignment-1",
          manuscriptId: "manuscript-1",
          editorId: "handling-editor-1",
          assignmentRole: "HANDLING_EDITOR",
          active: true,
          initialEditorialRecommendation: "REJECT",
          initialEditorialRecommendedAt: new Date(
            "2026-08-23T20:00:00.000Z",
          ),
          initialEditorialResolvedAt: null,
        }),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: "assignment-1",
            ...data,
          }),
        ),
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
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new EditorialRecommendationsService(
      prisma as never,
      transitions as never,
      events as never,
    );

    await service.overridePreReviewReject(
      "manuscript-1",
      "The manuscript should proceed to external peer review.",
      managingEditor as never,
    );

    expect(transaction.manuscript.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "manuscript-1",
          status: "AWAITING_EDITORIAL_DECISION",
        }),
      }),
    );

    expect(transaction.editorAssignment.update).toHaveBeenCalledWith({
      where: {
        id: "assignment-1",
      },
      data: {
        initialEditorialResolvedAt: expect.any(Date),
        initialEditorialResolvedById: "managing-editor-1",
        initialEditorialResolution: "OVERRIDDEN_TO_REVIEW",
        initialEditorialResolutionRationale:
          "The manuscript should proceed to external peer review.",
      },
    });

    expect(transitions.apply).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "OVERRIDE_PRE_REVIEW_REJECT",
        actor: managingEditor,
        metadata: expect.objectContaining({
          editorAssignmentId: "assignment-1",
          resolution: "OVERRIDDEN_TO_REVIEW",
        }),
      }),
    );

    expect(events.dispatch).toHaveBeenCalledWith([]);
  });
});
