# Review Schedule

The review schedule must be derived from reviewer assignments, not a separate manually maintained dataset.

Implemented backend behavior:

- `ReviewScheduleService.list` queries active reviewer assignments.
- `calculateReviewScheduleStatus` derives Completed, Invitation Overdue, Awaiting Acceptance, Overdue, Due Today, Due Soon, and On Track.
- Tests verify completed reviews are not marked overdue.

Remaining work:

- Connect `apps/web/app/editor/review-schedule/page.tsx` to the real API.
- Apply journal time-zone calculations.
- Add visual indicators and filters from the API.
