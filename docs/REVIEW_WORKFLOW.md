# Review Workflow

Reviewer assignments are represented by `ReviewerAssignment`, with reports stored in `ReviewReport` and `ReviewAnswer`.

Current implementation:

- Editors can create reviewer invitations in `ReviewerAssignmentsService.invite`.
- Duplicate active reviewer assignments for the same version are checked in application code.
- Reviewer responses update invitation response, agreement status, and assignment status.
- Review schedule status is derived from assignment dates in `ReviewScheduleService`.
- Completed reviews are not marked overdue by `calculateReviewScheduleStatus`.

Remaining implementation work:

- Secure invitation tokens with expiry and reviewer identity binding.
- Reviewer-owned endpoints for accepting, declining, drafting, and submitting reviews.
- Configurable review-form UI and autosave.
- Controlled reopening with audit records.
- Strict separation of author-visible comments and confidential editor comments across every API response.
