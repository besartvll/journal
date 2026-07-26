import { ForbiddenException } from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import {
  calculateReviewScheduleStatus,
  ReviewScheduleService,
} from "./review-schedule.service";

describe("calculateReviewScheduleStatus", () => {
  const now = new Date("2026-07-20T12:00:00Z");

  it("keeps completed reviews completed even when their due date is past", () => {
    expect(
      calculateReviewScheduleStatus(
        {
          assignmentId: "26-JEA-0001-001-REV01",
          invitationResponse: "ACCEPTED",
          invitationResponseDueAt: new Date("2026-07-10T12:00:00Z"),
          invitationSentAt: new Date("2026-07-01T12:00:00Z"),
          reviewDueAt: new Date("2026-07-10T12:00:00Z"),
          reviewSubmittedAt: new Date("2026-07-09T12:00:00Z"),
          status: "COMPLETED",
        },
        now,
      ),
    ).toMatchObject({ status: "Completed", daysOverdue: null });
  });

  it("marks accepted unsubmitted reviews overdue", () => {
    expect(
      calculateReviewScheduleStatus(
        {
          assignmentId: "26-JEA-0001-001-REV02",
          invitationResponse: "ACCEPTED",
          invitationResponseDueAt: new Date("2026-07-10T12:00:00Z"),
          invitationSentAt: new Date("2026-07-01T12:00:00Z"),
          reviewDueAt: new Date("2026-07-18T12:00:00Z"),
          reviewSubmittedAt: null,
          status: "REVIEW_IN_PROGRESS",
        },
        now,
      ),
    ).toMatchObject({ status: "Overdue", daysOverdue: 2 });
  });

  it("marks reviews due within seven days as due soon", () => {
    expect(
      calculateReviewScheduleStatus(
        {
          assignmentId: "26-JEA-0001-001-REV03",
          invitationResponse: "ACCEPTED",
          invitationResponseDueAt: new Date("2026-07-10T12:00:00Z"),
          invitationSentAt: new Date("2026-07-01T12:00:00Z"),
          reviewDueAt: new Date("2026-07-24T12:00:00Z"),
          reviewSubmittedAt: null,
          status: "REVIEW_IN_PROGRESS",
        },
        now,
      ),
    ).toMatchObject({ status: "Due Soon", daysRemaining: 4 });
  });
});

describe("ReviewScheduleService authorization", () => {
  const handlingEditor = {
    sub: "handling-editor-1",
    email: "handling@example.org",
    sessionId: "session-1",
    permissions: [PERMISSIONS.reviewsViewAssigned, PERMISSIONS.reviewersInvite],
    roleKeys: [ROLE_KEYS.handlingEditor],
    activeRoleKey: ROLE_KEYS.handlingEditor,
    journalIds: ["journal-1"],
  };

  it("forces Handling Editors into their own assignment and journal scope", async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const service = new ReviewScheduleService({
      reviewerAssignment: { findMany },
    } as never);

    await service.list({}, handlingEditor);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          active: true,
          handlingEditorId: "handling-editor-1",
          manuscript: { journalId: { in: ["journal-1"] } },
        },
      }),
    );
  });

  it("rejects attempts to select another Handling Editor", async () => {
    const service = new ReviewScheduleService({
      reviewerAssignment: { findMany: jest.fn() },
    } as never);

    await expect(
      service.list({ handlingEditorId: "handling-editor-2" }, handlingEditor),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("rejects journals outside the caller's assigned scope", async () => {
    const service = new ReviewScheduleService({
      reviewerAssignment: { findMany: jest.fn() },
    } as never);

    await expect(
      service.list({ journalId: "journal-2" }, handlingEditor),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
