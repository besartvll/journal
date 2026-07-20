import { calculateReviewScheduleStatus } from "./review-schedule.service";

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
