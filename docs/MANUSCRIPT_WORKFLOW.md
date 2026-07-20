# Manuscript Workflow

Workflow source of truth in code: `packages/shared/src/workflow.ts`.

```mermaid
stateDiagram-v2
  Draft --> Submitted
  Draft --> Archived
  Submitted --> Administrative_Check
  Submitted --> Awaiting_Editor_Assignment
  Submitted --> Desk_Rejected
  Submitted --> Withdrawn
  Administrative_Check --> Returned_for_Technical_Corrections
  Administrative_Check --> Awaiting_Editor_Assignment
  Administrative_Check --> Desk_Rejected
  Returned_for_Technical_Corrections --> Revision_Submitted
  Returned_for_Technical_Corrections --> Withdrawn
  Awaiting_Editor_Assignment --> Editor_Assigned
  Editor_Assigned --> Under_Initial_Editorial_Review
  Editor_Assigned --> Reviewer_Selection
  Under_Initial_Editorial_Review --> Desk_Rejected
  Under_Initial_Editorial_Review --> Reviewer_Selection
  Reviewer_Selection --> Reviewers_Invited
  Reviewers_Invited --> Under_Review
  Reviewers_Invited --> Reviews_Partially_Received
  Under_Review --> Reviews_Partially_Received
  Under_Review --> Reviews_Completed
  Reviews_Partially_Received --> Reviews_Completed
  Reviews_Partially_Received --> Awaiting_Editorial_Decision
  Reviews_Completed --> Awaiting_Editorial_Decision
  Awaiting_Editorial_Decision --> Major_Revision_Requested
  Awaiting_Editorial_Decision --> Minor_Revision_Requested
  Awaiting_Editorial_Decision --> Accepted
  Awaiting_Editorial_Decision --> Rejected
  Major_Revision_Requested --> Revision_Submitted
  Minor_Revision_Requested --> Revision_Submitted
  Revision_Submitted --> Revision_Under_Review
  Revision_Submitted --> Awaiting_Editorial_Decision
  Revision_Under_Review --> Reviews_Completed
  Revision_Under_Review --> Awaiting_Editorial_Decision
  Accepted --> In_Copyediting
  Accepted --> Ready_for_Publication
  In_Copyediting --> Proofs_Sent
  In_Copyediting --> Ready_for_Publication
  Proofs_Sent --> Proof_Corrections_Received
  Proof_Corrections_Received --> Ready_for_Publication
  Ready_for_Publication --> Published
  Desk_Rejected --> Archived
  Rejected --> Archived
  Withdrawn --> Archived
  Published --> Archived
```

Every status change must record previous status, new status, timestamp, user, reason, internal note, version, and related decision when applicable. `ManuscriptsService.changeStatus` records this in `ManuscriptStatusHistory`; some other services still update status directly and must be routed through a central workflow service in the next phase.
