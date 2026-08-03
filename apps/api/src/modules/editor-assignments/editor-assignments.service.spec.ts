import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { EditorAssignmentsService } from "./editor-assignments.service";

const managingEditor = {
  sub: "manager-1",
  email: "manager@example.org",
  sessionId: "session-1",
  permissions: [PERMISSIONS.manuscriptsAssignEditor],
  roleKeys: [ROLE_KEYS.managingEditor],
  activeRoleKey: ROLE_KEYS.managingEditor,
  journalIds: ["journal-1"],
};

describe("EditorAssignmentsService", () => {
  it("rejects assignment through a non-editorial active role", async () => {
    const service = new EditorAssignmentsService(
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.assign(
        "manuscript-1",
        { handlingEditorId: "editor-1" },
        { ...managingEditor, activeRoleKey: ROLE_KEYS.author },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("requires a reason when replacing a Handling Editor", async () => {
    const tx = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
          journalId: "journal-1",
          status: "EDITOR_ASSIGNED",
          currentVersionId: "version-1",
          handlingEditorId: "editor-old",
        }),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue({
          id: "editor-new",
          email: "new@example.org",
          fullName: "New Editor",
        }),
      },
      editorAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: "assignment-old",
          editorId: "editor-old",
        }),
        update: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback) => callback(tx)),
    };
    const service = new EditorAssignmentsService(
      prisma as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.assign(
        "manuscript-1",
        { handlingEditorId: "editor-new" },
        managingEditor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.editorAssignment.update).not.toHaveBeenCalled();
  });
});
