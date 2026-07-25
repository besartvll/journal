import { NotFoundException } from "@nestjs/common";
import { DecisionsService } from "./decisions.service";

describe("DecisionsService resource authorization", () => {
  it("rejects a final decision from an unassigned editor", async () => {
    const transaction = {
      manuscript: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          journalId: "journal-1",
          status: "AWAITING_EDITORIAL_DECISION",
          handlingEditorId: "another-editor",
          authors: [],
          journal: { contactEmail: "journal@example.org" },
          versions: [{ id: "version-1" }],
          editorAssignments: [],
        }),
      },
      editorialDecision: { create: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((callback) => callback(transaction)),
    };
    const service = new DecisionsService(
      prisma as never,
      { log: jest.fn() } as never,
      { logSystemEmail: jest.fn() } as never,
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
});
