# Architecture Overview

## Proposed Architecture

The platform is a TypeScript monorepo with a NestJS API, Next.js dashboard, shared workflow/permission package, Prisma database package, shared UI package, and environment validation package.

Core backend boundaries:

- Auth and users: registration, login, refresh-token rotation, account state, roles.
- Manuscripts: submission, author ordering, identifiers, immutable versions, status history.
- Editorial workflow: screening, assignments, reviewer matching, reviewer invitations.
- Reviews: structured forms, reports, assignment schedule, deadline indicators.
- Decisions and revisions: immutable letters, revision requests, version preservation.
- Communications: every outgoing email creates a communication log record.
- Reminders: BullMQ jobs deduplicate scheduled reminders and queue emails.
- Audit: immutable record of significant actions.

## Entity Model

Primary normalized tables:

`journals`, `journal_settings`, `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `authors`, `manuscripts`, `manuscript_authors`, `manuscript_versions`, `manuscript_files`, `editorial_board_members`, `editor_assignments`, `reviewers`, `reviewer_jel_codes`, `reviewer_assignments`, `review_forms`, `review_form_questions`, `review_reports`, `review_answers`, `revision_requests`, `editorial_decisions`, `communication_logs`, `email_templates`, `email_queue`, `notifications`, `reminder_rules`, `reminder_executions`, `manuscript_status_history`, `production_records`, `volumes`, `issues`, `published_articles`, `countries`, `article_types`, `jel_codes`, `keywords`, `manuscript_keywords`, `manuscript_jel_codes`, `audit_logs`, `system_settings`.

Important constraints:

- Manuscript ID is unique per journal.
- Version ID and reviewer assignment ID are globally unique.
- Author order is unique within a manuscript.
- One corresponding author per manuscript is enforced by SQL partial index.
- Duplicate active reviewer assignments for a version are prevented by SQL partial index and service validation.
- Review reports reference reviewer assignments.
- Decisions reference manuscript versions.
- Communications may reference manuscripts, versions, assignments, decisions, or revisions.
- Published articles reference accepted manuscripts.

## State Diagrams

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Submitted
  Submitted --> AdministrativeCheck
  AdministrativeCheck --> ReturnedForTechnicalCorrections
  AdministrativeCheck --> AwaitingEditorAssignment
  AdministrativeCheck --> DeskRejected
  AwaitingEditorAssignment --> EditorAssigned
  EditorAssigned --> ReviewerSelection
  ReviewerSelection --> ReviewersInvited
  ReviewersInvited --> UnderReview
  UnderReview --> ReviewsPartiallyReceived
  ReviewsPartiallyReceived --> ReviewsCompleted
  ReviewsCompleted --> AwaitingEditorialDecision
  AwaitingEditorialDecision --> MajorRevisionRequested
  AwaitingEditorialDecision --> MinorRevisionRequested
  AwaitingEditorialDecision --> Accepted
  AwaitingEditorialDecision --> Rejected
  MajorRevisionRequested --> RevisionSubmitted
  MinorRevisionRequested --> RevisionSubmitted
  RevisionSubmitted --> RevisionUnderReview
  RevisionSubmitted --> AwaitingEditorialDecision
  Accepted --> InCopyediting
  InCopyediting --> ProofsSent
  ProofsSent --> ProofCorrectionsReceived
  ProofCorrectionsReceived --> ReadyForPublication
  ReadyForPublication --> Published
  Published --> Archived
```

```mermaid
stateDiagram-v2
  [*] --> InvitationPending
  InvitationPending --> InvitationSent
  InvitationSent --> Accepted
  InvitationSent --> Declined
  InvitationSent --> NoResponse
  Accepted --> ReviewInProgress
  ReviewInProgress --> DueSoon
  ReviewInProgress --> Overdue
  ReviewInProgress --> Submitted
  Submitted --> Completed
  InvitationSent --> Cancelled
  ReviewInProgress --> Cancelled
```

```mermaid
sequenceDiagram
  participant Scheduler
  participant API
  participant DB
  participant Queue
  participant SMTP
  Scheduler->>API: Run due reminders
  API->>DB: Load active rules and assignments
  API->>DB: Upsert reminder_execution by executionKey
  API->>Queue: Enqueue reminder job
  Queue->>API: Execute reminder
  API->>DB: Create communication_log and email_queue
  API->>SMTP: Send email
  API->>DB: Store SMTP message ID, status, reminder count
```

## Role-Permission Matrix

The canonical matrix is in `packages/shared/src/permissions.ts`. Default coverage:

- System Administrator: all permissions.
- Editor-in-Chief: all manuscript visibility, editor assignment, decisions, reports, audit.
- Managing Editor: screening, workflow management, reviewer invitations, communications, reports.
- Handling Editor: assigned manuscripts, reviewer invitations, reviews, decisions.
- Reviewer: assigned manuscripts and review submission.
- Author: own manuscripts and submissions.
- Production Editor: accepted manuscripts and publication workflow.
- Read-only Auditor: manuscripts, reports, audit logs.

## API Endpoint List

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `POST /api/auth/forgot-password`
- `POST /api/auth/reset-password`
- `GET /api/users`
- `GET /api/journals`
- `GET /api/journals/:id/settings`
- `POST /api/manuscripts`
- `GET /api/manuscripts`
- `GET /api/manuscripts/:id`
- `PATCH /api/manuscripts/:id/status`
- `GET /api/reviewers`
- `GET /api/reviewer-assignments`
- `POST /api/reviewer-assignments/invite`
- `PATCH /api/reviewer-assignments/:id/respond`
- `GET /api/review-schedule`
- `GET /api/communications`
- `GET /api/communications/manuscript/:id`
- `POST /api/communications/manual`
- `GET /api/decisions`
- `POST /api/decisions`
- `POST /api/reminders/run-due`
- `GET /api/dashboard/editorial`
- `GET /api/audit-logs`
- `GET /api/health`

## Frontend Page Map

- Public: `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`.
- Author: `/manuscripts/new`, `/manuscripts`.
- Editor: `/`, `/manuscripts`, `/editor/review-schedule`, `/editor/communications`.
- Administrator: `/admin/settings`, `/admin/audit-log`.

## Implementation Roadmap

1. Phase 1: project setup, auth, RBAC, journal settings, profiles, database foundations.
2. Phase 2: authors, submission wizard, register, immutable versions, files.
3. Phase 3: screening, editorial board, editor assignments, reviewer database.
4. Phase 4: reviewer invitations, assignments, structured reviews, derived schedule.
5. Phase 5: revisions, decisions, communication log, email templates.
6. Phase 6: reminders, alerts, jobs, dashboards.
7. Phase 7: production, publication, reports, audit log expansion.
8. Phase 8: security hardening, test coverage, deployment runbooks.
