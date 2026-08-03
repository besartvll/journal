# Phase 2 Editorial Workflow Implementation

## Scope

Phase 2 connects Author draft and submission through editorial screening,
Handling Editor assignment, Reviewer invitations, double-blind review, and
`REVIEWS_COMPLETED`. It does not implement recommendations by the Handling
Editor, editorial decisions, revisions, acceptance, production, proofs,
publication, DOI registration, or Crossref integration.

The implementation follows the findings and status mappings approved in
`docs/PHASE_1_EDITORIAL_WORKFLOW_AUDIT.md`.

## Architecture

- `RbacGuard` resolves permissions and journal scope from the selected active
  role assignment only. Other assigned roles do not contribute permissions.
- `AuthService` persists the selected role in `UserSession.activeRoleKey`,
  restores it on refresh, validates switches against active assignments, and
  falls back safely if a role is removed.
- `ManuscriptTransitionService` is the authoritative Phase 2 status writer.
  It validates source state, active role, journal scope, required records,
  required files, active editor assignment, Reviewer thresholds, and final
  report thresholds.
- `WorkflowEventsService` records the audit event, in-app notification,
  communication record, and queued email attempt in the workflow transaction.
  Queue dispatch occurs after commit and email failure does not roll back the
  editorial operation.
- Submitted `ManuscriptVersion` records are locked. A technical-correction
  outcome creates a new draft version and retains the submitted version.
- `EditorialScreening`, `EditorAssignment`, `ReviewRound`,
  `ReviewerAssignment`, and `ReviewReport` are connected to the same manuscript
  and immutable version.

## Database Changes

Migration: `20260803000000_phase_2_editorial_workflow`

The non-destructive migration adds:

- anonymous and identifying supplementary file categories;
- file processing and Reviewer-approval fields;
- direct manuscript declarations and submission confirmations;
- formal `EditorialScreening` records;
- formal `ReviewRound` records and required-review counts;
- round, decline, replacement, and invitation-token fields on Reviewer
  assignments;
- typed recommendation and structured assessment fields on review reports;
- session, active-role, manuscript, version, round, and metadata context on
  audit logs;
- indexes and foreign keys for version, round, assignment, and report scope.

Existing Reviewer assignments and reports are backfilled to round 1 where
possible. No table or existing workflow data is dropped.

## Submission And Files

The Author wizard saves metadata, ordered authors, affiliation, corresponding
author, ORCID, declarations, and confirmations. Files are uploaded through a
15-minute S3-compatible signed PUT URL and finalized only after object size is
verified with `HeadObject`.

Submission requires:

- title and abstract;
- at least one ordered Author;
- ethics, conflict-of-interest, and data-availability declarations;
- originality and not-under-review confirmations;
- a finalized `ANONYMOUS_MANUSCRIPT` file;
- a separate finalized `TITLE_PAGE` file.

The Editor approves anonymous files during successful screening. Approval sets
`REVIEWER_VISIBLE`, records the approving user and time, and records metadata
sanitation. Title pages and identifying supplementary files remain
`AUTHOR_VISIBLE` and are never returned by Reviewer APIs.

## Editorial Operations

Screening supports three outcomes with a required message:

- `RETURN_FOR_CORRECTION`: notify Authors and create a new editable version;
- `DESK_REJECT`: notify Authors and terminate the Phase 2 path;
- `PROCEED_TO_REVIEW`: approve anonymous files and await editor assignment.

Managing Editors and Editors-in-Chief can assign or replace an eligible active
Handling Editor in their journal scope. Replacements require a reason and end
the prior assignment without deleting history.

Only the assigned Handling Editor can start a review round, search Reviewers,
invite Reviewers, mark an invitation expired, or replace a declined/expired
Reviewer. The default round requires two accepted Reviewers and two final
reports.

Reviewers must provide a conflict declaration. Acceptance also requires the
confidentiality agreement. Declines require a reason. Accepted Reviewers see
only approved anonymous files for their assigned version.

Final reports include typed recommendation, structured assessments, separate
Author and confidential Editor comments, and an optional sanitized anonymous
attachment. Final reports are locked. An authorized Editor can reopen a report
only while the manuscript remains `UNDER_REVIEW`.

## Endpoints

| Method      | Endpoint                                             | Purpose                                    |
| ----------- | ---------------------------------------------------- | ------------------------------------------ |
| `POST`      | `/api/files/manuscript/:id/initiate-upload`          | Start Author file upload                   |
| `POST`      | `/api/files/reviewer-assignment/:id/initiate-upload` | Start anonymous review-attachment upload   |
| `POST`      | `/api/files/:id/finalize-upload`                     | Verify and finalize an object              |
| `GET`       | `/api/files/manuscript/:id`                          | List role-filtered files                   |
| `GET`       | `/api/files/:id/signed-url`                          | Authorize and audit a short download URL   |
| `GET`       | `/api/editorial-screening/:manuscriptId`             | Read screening history                     |
| `POST`      | `/api/editorial-screening`                           | Complete screening                         |
| `GET`       | `/api/editor-assignments/eligible`                   | List eligible Handling Editors             |
| `GET/POST`  | `/api/editor-assignments/manuscript/:id`             | Read history or assign an editor           |
| `GET`       | `/api/review-rounds/manuscript/:id`                  | Read review rounds                         |
| `POST`      | `/api/review-rounds/manuscript/:id/start`            | Start a review round                       |
| `GET`       | `/api/reviewers`                                     | Search safe Reviewer profiles and workload |
| `POST`      | `/api/reviewer-assignments/invite`                   | Invite one Reviewer                        |
| `POST`      | `/api/reviewer-assignments/invite-batch`             | Invite multiple Reviewers                  |
| `PATCH`     | `/api/reviewer-assignments/:id/respond`              | Accept or decline                          |
| `PATCH`     | `/api/reviewer-assignments/:id/expire`               | Record invitation expiry                   |
| `PATCH`     | `/api/reviewer-assignments/:id/replace`              | Replace a Reviewer                         |
| `GET`       | `/api/review-reports/assignment/:id`                 | Read a scoped report                       |
| `POST`      | `/api/review-reports`                                | Save draft or submit final report          |
| `PATCH`     | `/api/review-reports/:id/reopen`                     | Explicitly reopen a final report           |
| `GET`       | `/api/notifications`                                 | List notifications                         |
| `PATCH`     | `/api/notifications/:id/read`                        | Mark a notification read                   |

## Frontend Routes

- `/manuscripts/new`: Author submission wizard and real object upload.
- `/manuscripts`: role-scoped manuscript register.
- `/manuscripts/:id`: metadata, timeline, correction, screening, assignment,
  and Reviewer-management actions selected by active role.
- `/editor/submissions`: new-submission and screening queue.
- `/handling-editor/manuscripts`: assigned-manuscript queue.
- `/editor/review-schedule`: live assignment deadlines and reminder counts.
- `/reviewer/assignments`: Reviewer invitation and report queue.
- `/reviewer/assignments/:id`: response, anonymous files, draft report, final
  report, and anonymous attachment.

## Known Limitations

- Object storage must be configured with browser CORS for signed PUT uploads.
- Document metadata sanitation is an Author/Reviewer attestation followed by
  editorial approval; no content-disarm or antivirus engine is bundled.
- Invitation expiry is an explicit Handling Editor action. Existing reminder
  jobs notify overdue work but do not automatically replace a Reviewer.
- Phase 2 creates and uses the first review round. Later revision and re-review
  round orchestration belongs to Phase 3.
- No Phase 3 status, decision, production, proof, publication, DOI, or Crossref
  action was added.
