import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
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
      $executeRaw: jest.fn(),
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
      reviewerAssignment: { updateMany: jest.fn() },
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

  it("maps the active-assignment constraint to a conflict response", async () => {
    const service = new EditorAssignmentsService(
      {
        $transaction: jest.fn().mockRejectedValue({ code: "P2002" }),
      } as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.assign(
        "manuscript-1",
        { handlingEditorId: "editor-1" },
        managingEditor,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it.each(["EDITOR_ASSIGNED", "UNDER_REVIEW"])(
    "transfers active review scope when reassigned from %s",
    async (status) => {
      const tx = {
        $executeRaw: jest.fn(),
        manuscript: {
          findFirst: jest.fn().mockResolvedValue({
            id: "manuscript-1",
            manuscriptId: "26-JEA-0001",
            journalId: "journal-1",
            status,
            currentVersionId: "version-1",
            handlingEditorId: "editor-old",
          }),
          update: jest.fn(),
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
          create: jest.fn().mockResolvedValue({ id: "assignment-new" }),
        },
        reviewerAssignment: {
          updateMany: jest.fn().mockResolvedValue({ count: 2 }),
        },
      };
      const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
      const events = {
        record: jest.fn().mockResolvedValue([]),
        dispatch: jest.fn(),
      };
      const service = new EditorAssignmentsService(
        prisma as never,
        {} as never,
        events as never,
      );

      await service.assign(
        "manuscript-1",
        { handlingEditorId: "editor-new", reason: "Workload transfer" },
        managingEditor,
      );

      expect(tx.reviewerAssignment.updateMany).toHaveBeenCalledWith({
        where: {
          manuscriptId: "manuscript-1",
          active: true,
          handlingEditorId: "editor-old",
        },
        data: { handlingEditorId: "editor-new" },
      });
    },
  );
});
