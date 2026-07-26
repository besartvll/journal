import { BadRequestException } from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { ReviewerAssignmentsService } from "./reviewer-assignments.service";

describe("ReviewerAssignmentsService authorization", () => {
  it("rejects assigning a manuscript author as its reviewer", async () => {
    const prisma = {
      manuscriptVersion: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: "version-1",
          manuscriptId: "manuscript-1",
          versionId: "26-JEA-0001-001",
          manuscript: {
            id: "manuscript-1",
            manuscriptId: "26-JEA-0001",
            journalId: "journal-1",
            createdById: "author-user",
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
        }),
      },
      reviewer: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: "reviewer-1",
          userId: "author-user",
          email: "author@example.org",
          name: "Conflicted Author",
          active: true,
          blacklisted: false,
        }),
      },
      editorAssignment: {
        findFirst: jest.fn().mockResolvedValue({ id: "assignment-1" }),
      },
      reviewerAssignment: {
        findFirst: jest.fn(),
        create: jest.fn(),
      },
    };
    const service = new ReviewerAssignmentsService(
      prisma as never,
      { log: jest.fn() } as never,
      { logSystemEmail: jest.fn() } as never,
    );

    await expect(
      service.invite(
        {
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          reviewerId: "reviewer-1",
        },
        {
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
        },
      ),
    ).rejects.toThrow(
      new BadRequestException(
        "Reviewer cannot review a manuscript they authored",
      ),
    );
    expect(prisma.reviewerAssignment.create).not.toHaveBeenCalled();
  });
});
