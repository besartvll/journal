# Role And Permission Matrix

## Active-Role Rule

Every authenticated request uses one active role stored in the session. The
backend loads permissions and journal scope only from that active assignment.
Possessing another role does not grant its permissions until the user performs
an authorized workspace switch.

Role removal, role deactivation, user deactivation, revoked sessions, and
expired sessions are checked on requests. A removed active role falls back to a
remaining active assignment; an inactive account receives `401`.

## Phase 2 Matrix

| Role                 | Workspace                    | Manuscript scope                  | Phase 2 write authority                                                       |
| -------------------- | ---------------------------- | --------------------------------- | ----------------------------------------------------------------------------- |
| System Administrator | `/admin/dashboard`           | Administration and reports only   | No automatic editorial authority                                              |
| Editor-in-Chief      | `/editor/dashboard`          | Assigned journals                 | Screen, assign/replace Handling Editor, view reports, reopen eligible reports |
| Managing Editor      | `/editor/dashboard`          | Assigned journals                 | Screen, assign/replace Handling Editor, view reports, reopen eligible reports |
| Handling Editor      | `/handling-editor/dashboard` | Active editor assignments only    | Start round, search/invite/expire/replace Reviewers, monitor reports          |
| Reviewer             | `/reviewer/dashboard`        | Own assignment only               | Accept/decline, read approved anonymous files, save/submit own report         |
| Author               | `/author/dashboard`          | Owned/coauthored manuscripts only | Create/update draft, upload Author files, submit/resubmit correction version  |
| Production Editor    | `/production/dashboard`      | Production-stage manuscripts only | No Phase 2 editorial write authority                                          |
| Read-only Auditor    | `/audit/dashboard`           | Read-only operational/audit scope | No mutation authority                                                         |

## Sensitive Data Rules

| Data                            | Author                       | Reviewer                 | Handling Editor        | Managing Editor / EIC    | Auditor                   |
| ------------------------------- | ---------------------------- | ------------------------ | ---------------------- | ------------------------ | ------------------------- |
| Author identity                 | Own manuscript               | Denied                   | Allowed for assignment | Allowed in journal scope | Read-only policy scope    |
| Title page                      | Own manuscript               | Denied                   | Allowed                | Allowed                  | Read-only policy scope    |
| Identifying supplement          | Own manuscript               | Denied                   | Allowed                | Allowed                  | Read-only policy scope    |
| Approved anonymous manuscript   | Own manuscript               | Accepted assignment only | Allowed                | Allowed                  | Read-only policy scope    |
| Reviewer identity               | Denied                       | Own identity only        | Assigned manuscript    | Journal scope            | Read-only policy scope    |
| Comments to Authors             | Decision delivery is Phase 3 | Own report               | Assigned manuscript    | Journal scope            | Read-only policy scope    |
| Confidential comments to Editor | Denied                       | Own report               | Assigned manuscript    | Journal scope            | Sensitive read scope only |

## Workspace Switching

`POST /api/auth/workspace` accepts only a role key attached to an active role
assignment for the current user. The new role is stored on the current session,
returned by `/api/auth/me`, restored by refresh, and used by `RbacGuard`.
Frontend route metadata checks the same workspace and permission combination;
backend guards and resource queries remain authoritative.
