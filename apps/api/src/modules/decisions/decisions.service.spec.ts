import { NotFoundException } from "@nestjs/common";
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