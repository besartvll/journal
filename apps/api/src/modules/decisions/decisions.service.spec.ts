import { BadRequestException, NotFoundException } from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { DecisionsService } from "./decisions.service";

describe("DecisionsService resource authorization", () => {
  it("rejects a final decision from an unassigned editor", async () => {
    const transaction = {
      manuscript: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          journalId: "journal-1",
          status: "AWAITING_EDITORIAL_DECISION",
          currentVersionId: "version-1",
          handlingEditorId: "another-editor",
          authors: [],
          journal: { contactEmail: "journal@example.org" },
          versions: [{ id: "version-1" }],
          editorAssignments: [],
        }),
      },
      editorialDecision: {
        create: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(transaction)),
    };

    const service = new DecisionsService(
  prisma as never,
  { log: jest.fn() } as never,
  { logSystemEmail: jest.fn() } as never,
  { apply: jest.fn() } as never,
  { dispatch: jest.fn() } as never,
);

    await expect(
      service.create(
        {
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          decisionType: "ACCEPT",
          decisionLetter: "Accepted",
          includedReviewerComments: [],
        },
        {
          sub: "editor-1",
          email: "editor@example.org",
          sessionId: "session-1",
          permissions: ["decisions.approve"],
          roleKeys: ["EDITOR_IN_CHIEF"],
          activeRoleKey: "EDITOR_IN_CHIEF",
          journalIds: ["journal-1"],
        },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(transaction.editorialDecision.create).not.toHaveBeenCalled();
  });

  it("limits Handling Editors to decisions for assigned manuscripts", async () => {
    const findMany = jest.fn().mockResolvedValue([]);

    const service = new DecisionsService(
  { editorialDecision: { findMany } } as never,
  { log: jest.fn() } as never,
  { logSystemEmail: jest.fn() } as never,
  { apply: jest.fn() } as never,
  { dispatch: jest.fn() } as never,
);

    await service.list({
      sub: "editor-1",
      email: "editor@example.org",
      sessionId: "session-1",
      permissions: [
        PERMISSIONS.decisionsRecommend,
        PERMISSIONS.manuscriptsReadAssigned,
      ],
      roleKeys: [ROLE_KEYS.handlingEditor],
      activeRoleKey: ROLE_KEYS.handlingEditor,
      journalIds: ["journal-1"],
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          manuscript: {
            OR: [
              { handlingEditorId: "editor-1" },
              {
                editorAssignments: {
                  some: {
                    editorId: "editor-1",
                    active: true,
                  },
                },
              },
            ],
          },
        },
      }),
    );
  });
});

  it.each([
    ["MINOR_REVISION", "Minor Revision", "REQUEST_MINOR_REVISION"],
    ["MAJOR_REVISION", "Major Revision", "REQUEST_MAJOR_REVISION"],
  ] as const)(
    "creates a revision request for %s",
    async (decisionType, revisionType, workflowAction) => {
      const decisionDate = new Date("2026-08-23T08:00:00.000Z");

      const transaction = {
        manuscript: {
          findUniqueOrThrow: jest.fn().mockResolvedValue({
            id: "manuscript-1",
            manuscriptId: "26-JEA-0001",
            journalId: "journal-1",
            status: "AWAITING_EDITORIAL_DECISION",
            currentVersionId: "version-1",
            handlingEditorId: "handling-editor-1",
            authors: [
              {
                isCorresponding: true,
                author: {
                  email: "author@example.org",
                },
              },
            ],
            journal: {
              contactEmail: "journal@example.org",
            },
            versions: [{ id: "version-1" }],
            editorAssignments: [],
          }),
          update: jest.fn().mockResolvedValue({}),
        },
        reviewRound: {
          findFirst: jest.fn().mockResolvedValue({
            id: "round-1",
            status: "REVIEWS_COMPLETED",
            handlingEditorRecommendation: decisionType,
            handlingEditorRationale: "Revision is required.",
            handlingEditorRecommendedById: "handling-editor-1",
            handlingEditorRecommendedAt: decisionDate,
          }),
        },
        editorialDecision: {
          create: jest.fn().mockResolvedValue({
            id: "decision-1",
            decisionDate,
          }),
        },
        revisionRequest: {
          aggregate: jest.fn().mockResolvedValue({
            _max: {
              versionNumber: 1,
            },
          }),
          create: jest.fn().mockResolvedValue({
            id: "revision-1",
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
            status:
              decisionType === "MINOR_REVISION"
                ? "MINOR_REVISION_REQUESTED"
                : "MAJOR_REVISION_REQUESTED",
            currentVersionId: "version-1",
          },
          recordedEmails: [],
        }),
      };

      const communications = {
        logSystemEmail: jest.fn().mockResolvedValue({}),
      };

      const audit = {
        log: jest.fn().mockResolvedValue({}),
      };

      const events = {
        dispatch: jest.fn().mockResolvedValue(undefined),
      };

      const service = new DecisionsService(
        prisma as never,
        audit as never,
        communications as never,
        transitions as never,
        events as never,
      );

      await service.create(
        {
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          decisionType,
          decisionLetter: "Please revise the manuscript.",
          includedReviewerComments: [],
          revisionDueAt: "2026-09-23T00:00:00.000Z",
        },
        {
          sub: "editor-in-chief-1",
          email: "editor.in.chief@example.org",
          sessionId: "session-1",
          permissions: [
            PERMISSIONS.decisionsApprove,
            PERMISSIONS.manuscriptsReadAll,
          ],
          roleKeys: [ROLE_KEYS.editorInChief],
          activeRoleKey: ROLE_KEYS.editorInChief,
          journalIds: ["journal-1"],
        },
      );

      expect(transitions.apply).toHaveBeenCalledWith(
        transaction,
        expect.objectContaining({
          manuscriptId: "manuscript-1",
          action: workflowAction,
        }),
      );

      expect(transaction.revisionRequest.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          versionNumber: 2,
          revisionType,
          decision: decisionType,
          status: "Requested",
          handlingEditorId: "handling-editor-1",
        }),
      });

            expect(transaction.manuscript.update).toHaveBeenCalledWith({
        where: {
          id: "manuscript-1",
        },
        data: {
          latestDecisionId: "decision-1",
          decisionDate,
        },
      });
    },
  );

  it("creates a final rejection decision without a revision request", async () => {
    const decisionDate = new Date("2026-08-23T08:00:00.000Z");

    const transaction = {
      manuscript: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
          journalId: "journal-1",
          status: "AWAITING_EDITORIAL_DECISION",
          currentVersionId: "version-1",
          handlingEditorId: "handling-editor-1",
          authors: [
            {
              isCorresponding: true,
              author: {
                email: "author@example.org",
              },
            },
          ],
          journal: {
            contactEmail: "journal@example.org",
          },
          versions: [{ id: "version-1" }],
          editorAssignments: [],
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      reviewRound: {
        findFirst: jest.fn().mockResolvedValue({
          id: "round-1",
          status: "REVIEWS_COMPLETED",
          handlingEditorRecommendation: "REJECT",
          handlingEditorRationale: "The reviews support rejection.",
          handlingEditorRecommendedById: "handling-editor-1",
          handlingEditorRecommendedAt: decisionDate,
        }),
      },
      editorialDecision: {
        create: jest.fn().mockResolvedValue({
          id: "decision-1",
          decisionDate,
        }),
      },
      revisionRequest: {
        aggregate: jest.fn(),
        create: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(transaction)),
    };

    const transitions = {
      apply: jest.fn().mockResolvedValue({
        manuscript: {
          id: "manuscript-1",
          status: "REJECTED",
          currentVersionId: "version-1",
        },
        recordedEmails: [],
      }),
    };

    const communications = {
      logSystemEmail: jest.fn().mockResolvedValue({}),
    };

    const audit = {
      log: jest.fn().mockResolvedValue({}),
    };

    const events = {
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new DecisionsService(
      prisma as never,
      audit as never,
      communications as never,
      transitions as never,
      events as never,
    );

    await service.create(
      {
        manuscriptId: "manuscript-1",
        versionId: "version-1",
        decisionType: "REJECT",
        decisionLetter: "The manuscript is rejected.",
        includedReviewerComments: [],
      },
      {
        sub: "editor-in-chief-1",
        email: "editor.in.chief@example.org",
        sessionId: "session-1",
        permissions: [
          PERMISSIONS.decisionsApprove,
          PERMISSIONS.manuscriptsReadAll,
        ],
        roleKeys: [ROLE_KEYS.editorInChief],
        activeRoleKey: ROLE_KEYS.editorInChief,
        journalIds: ["journal-1"],
      },
    );

    expect(transitions.apply).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "REJECT_MANUSCRIPT",
      }),
    );

    expect(transaction.revisionRequest.create).not.toHaveBeenCalled();
    expect(transaction.revisionRequest.aggregate).not.toHaveBeenCalled();

    expect(transaction.manuscript.update).toHaveBeenCalledWith({
      where: {
        id: "manuscript-1",
      },
      data: {
        latestDecisionId: "decision-1",
        decisionDate,
      },
    });
  });



it("allows a final pre-review REJECT when the Handling Editor recommended rejection", async () => {
  const decisionDate = new Date("2026-08-24T00:00:00.000Z");
  const recommendedAt = new Date("2026-08-23T20:00:00.000Z");

  const transaction = {
    manuscript: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        id: "manuscript-1",
        manuscriptId: "26-JEA-0001",
        journalId: "journal-1",
        status: "AWAITING_EDITORIAL_DECISION",
        currentVersionId: "version-1",
        handlingEditorId: "handling-editor-1",
        authors: [
          {
            isCorresponding: true,
            author: {
              email: "author@example.org",
            },
          },
        ],
        journal: {
          contactEmail: "journal@example.org",
        },
        versions: [{ id: "version-1" }],
        editorAssignments: [],
      }),
      update: jest.fn().mockResolvedValue({}),
    },

    reviewRound: {
      findFirst: jest.fn().mockResolvedValue(null),
    },

    editorAssignment: {
      findFirst: jest.fn().mockResolvedValue({
        id: "assignment-1",
        manuscriptId: "manuscript-1",
        editorId: "handling-editor-1",
        assignmentRole: "HANDLING_EDITOR",
        active: true,
        assignedAt: new Date("2026-08-23T10:00:00.000Z"),
        initialEditorialRecommendation: "REJECT",
        initialEditorialRationale: "The manuscript is not suitable for peer review.",
        initialEditorialRecommendedAt: recommendedAt,
        initialEditorialResolvedAt: null,
      }),
      update: jest.fn().mockResolvedValue({}),
    },

    editorialDecision: {
      create: jest.fn().mockResolvedValue({
        id: "decision-1",
        decisionDate,
      }),
    },

    revisionRequest: {
      aggregate: jest.fn(),
      create: jest.fn(),
    },
  };

  const prisma = {
    $transaction: jest.fn((callback) => callback(transaction)),
  };

  const transitions = {
    apply: jest.fn().mockResolvedValue({
      manuscript: {
        id: "manuscript-1",
        status: "REJECTED",
        currentVersionId: "version-1",
      },
      recordedEmails: [],
    }),
  };

  const service = new DecisionsService(
    prisma as never,
    { log: jest.fn() } as never,
    { logSystemEmail: jest.fn() } as never,
    transitions as never,
    { dispatch: jest.fn() } as never,
  );

  await service.create(
    {
      manuscriptId: "manuscript-1",
      versionId: "version-1",
      decisionType: "REJECT",
      decisionLetter: "The manuscript is rejected before peer review.",
      includedReviewerComments: [],
      notes: "Final pre-review rejection confirmed.",
    },
    {
      sub: "managing-editor-1",
      email: "managing.editor@example.org",
      sessionId: "session-1",
      permissions: [
        PERMISSIONS.decisionsApprove,
        PERMISSIONS.manuscriptsReadAll,
      ],
      roleKeys: [ROLE_KEYS.managingEditor],
      activeRoleKey: ROLE_KEYS.managingEditor,
      journalIds: ["journal-1"],
    },
  );

  expect(transaction.reviewRound.findFirst).toHaveBeenCalled();

  expect(transaction.editorAssignment.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        manuscriptId: "manuscript-1",
        assignmentRole: "HANDLING_EDITOR",
        active: true,
        initialEditorialRecommendation: "REJECT",
        initialEditorialResolvedAt: null,
      }),
    }),
  );

  expect(transaction.editorialDecision.create).toHaveBeenCalledWith({
    data: expect.objectContaining({
      manuscriptId: "manuscript-1",
      versionId: "version-1",
      decisionType: "REJECT",
      decisionMakerId: "managing-editor-1",
      handlingEditorRecommendation: "REJECT",
      immutableSnapshot: expect.objectContaining({
        decisionSource: "PRE_REVIEW",
        editorAssignmentId: "assignment-1",
        handlingEditorRecommendation: "REJECT",
      }),
    }),
  });

  expect(transitions.apply).toHaveBeenCalledWith(
    transaction,
    expect.objectContaining({
      manuscriptId: "manuscript-1",
      action: "REJECT_MANUSCRIPT",
      metadata: expect.objectContaining({
        decisionSource: "PRE_REVIEW",
        handlingEditorRecommendation: "REJECT",
      }),
    }),
  );

  expect(transaction.editorAssignment.update).toHaveBeenCalledWith({
    where: {
      id: "assignment-1",
    },
    data: expect.objectContaining({
      initialEditorialResolvedAt: decisionDate,
      initialEditorialResolvedById: "managing-editor-1",
      initialEditorialResolution: "REJECTED",
    }),
  });

  expect(transaction.revisionRequest.create).not.toHaveBeenCalled();
});

it.each([
  "ACCEPT",
  "MINOR_REVISION",
  "MAJOR_REVISION",
] as const)(
  "blocks %s before peer review even when a pre-review rejection recommendation exists",
  async (decisionType) => {
    const transaction = {
      manuscript: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
          journalId: "journal-1",
          status: "AWAITING_EDITORIAL_DECISION",
          currentVersionId: "version-1",
          handlingEditorId: "handling-editor-1",
          authors: [],
          journal: {
            contactEmail: "journal@example.org",
          },
          versions: [{ id: "version-1" }],
          editorAssignments: [],
        }),
      },

      reviewRound: {
        findFirst: jest.fn().mockResolvedValue(null),
      },

      editorAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: "assignment-1",
          initialEditorialRecommendation: "REJECT",
          initialEditorialRationale: "Do not send to peer review.",
          initialEditorialRecommendedAt: new Date(),
          initialEditorialResolvedAt: null,
        }),
      },

      editorialDecision: {
        create: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(transaction)),
    };

    const service = new DecisionsService(
      prisma as never,
      { log: jest.fn() } as never,
      { logSystemEmail: jest.fn() } as never,
      { apply: jest.fn() } as never,
      { dispatch: jest.fn() } as never,
    );

    await expect(
      service.create(
        {
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          decisionType,
          decisionLetter: "Decision",
          includedReviewerComments: [],
        },
        {
          sub: "managing-editor-1",
          email: "managing.editor@example.org",
          sessionId: "session-1",
          permissions: [
            PERMISSIONS.decisionsApprove,
            PERMISSIONS.manuscriptsReadAll,
          ],
          roleKeys: [ROLE_KEYS.managingEditor],
          activeRoleKey: ROLE_KEYS.managingEditor,
          journalIds: ["journal-1"],
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(transaction.editorialDecision.create).not.toHaveBeenCalled();
  },
);
