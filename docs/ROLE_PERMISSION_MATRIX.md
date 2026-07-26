# Role Permission Matrix

| Role key               | Display name         | Workspace                    | Main scope                                                      |
| ---------------------- | -------------------- | ---------------------------- | --------------------------------------------------------------- |
| `SYSTEM_ADMINISTRATOR` | System Administrator | `/admin/dashboard`           | All configured permissions                                      |
| `EDITOR_IN_CHIEF`      | Editor-in-Chief      | `/editor/dashboard`          | Journal-wide editorial work, final decisions, sensitive reports |
| `MANAGING_EDITOR`      | Managing Editor      | `/editor/dashboard`          | Journal operations without final decision approval/send         |
| `HANDLING_EDITOR`      | Handling Editor      | `/handling-editor/dashboard` | Assigned manuscripts and their review workflow                  |
| `REVIEWER`             | Reviewer             | `/reviewer/dashboard`        | Assigned invitations, manuscript versions, and reviews          |
| `AUTHOR`               | Author               | `/author/dashboard`          | Authored manuscripts, drafts, submissions, revisions            |
| `PRODUCTION_EDITOR`    | Production Editor    | `/production/dashboard`      | Accepted and production-stage manuscripts                       |
| `READ_ONLY_AUDITOR`    | Read-only Auditor    | `/audit/dashboard`           | Read-only history, reports, settings view, and audit logs       |

The complete executable matrix is `ROLE_PERMISSION_MATRIX` in `packages/shared/src/permissions.ts` and is synchronized into `role_permissions` by the seed.

The auditor has no create, update, submit, send, manage, assign, reopen, or delete permission. Managing Editor deliberately excludes `decisions.approve` and `decisions.send`, even though it shares the Editor-in-Chief route.
