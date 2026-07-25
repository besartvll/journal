# Commit 92729aa Authenticated Workspace Audit

## Scope inspected

Commit `92729aa44bae8a0748c6fad4c4518b7c62942a17` (`feat(rbac): add authenticated role workspaces`) changed 56 files with 2,600 additions and 412 deletions. It introduced the authentication context, role listing API, shared permission matrix, eight required workspace routes, two legacy workspace routes, dashboard UI/API code, access-state pages, role-aware navigation, seeded role accounts, and initial RBAC tests and documentation.

The audit used:

- `git show --stat 92729aa`
- `git show --name-status 92729aa`
- `git show 92729aa`
- `git diff 92729aa^ 92729aa`
- `git diff 92729aa..HEAD`

Later commits retained the workspace implementation while repairing local authentication (`93b2cf0`) and manuscript draft/submission persistence (`49a7afc`, `362e983`). Those fixes were preserved.

## Findings

| Feature                      | Original state                 | Finding      | Corrective state                                                                       |
| ---------------------------- | ------------------------------ | ------------ | -------------------------------------------------------------------------------------- |
| Eight required routes        | Present                        | PARTIAL      | Retained and mapped to stable role keys                                                |
| Stable role identity         | Display labels                 | INSECURE     | Eight machine-readable keys are now the source of truth                                |
| PostgreSQL roles/permissions | Present                        | PARTIAL      | Active roles, active assignments, primary assignment, and session workspace persisted  |
| Effective permissions        | Embedded in JWT                | INSECURE     | Recalculated from active database assignments on every request                         |
| Primary role                 | Priority switch in service     | PARTIAL      | Explicit `UserRole.primary` with validated fallback                                    |
| Multi-role switching         | Client state only              | BROKEN       | Backend-validated and session-persisted `/api/auth/workspace`                          |
| Login redirects              | Duplicated display-name switch | PARTIAL      | Shared `getDefaultWorkspaceRoute`                                                      |
| Session restoration          | Refresh cookie                 | PARTIAL      | Restores validated active workspace and current permissions                            |
| Role removal/deactivation    | Stale until token expiry       | INSECURE     | Takes effect on the next guarded request                                               |
| Frontend route protection    | Client layout only             | PARTIAL      | Cookie middleware plus centralized route metadata and guarded layout                   |
| Navigation                   | One hard-coded array           | PARTIAL      | Central navigation metadata filtered by workspace and permission                       |
| Dashboard APIs               | `/dashboard/me` and editorial  | DISCONNECTED | Seven explicit role-scoped endpoints plus compatibility dispatcher                     |
| Dashboard data               | Real but generic               | PARTIAL      | Role-specific PostgreSQL metrics and scoped records                                    |
| Reviewer identity protection | Assignment payload leaked data | INSECURE     | Double-blind redaction and reviewer ownership checks                                   |
| Author resource access       | Mostly scoped                  | PARTIAL      | 404 existence hiding and locked-version rules retained                                 |
| Production access            | Unscoped records               | INSECURE     | Journal and production-stage eligibility enforced                                      |
| Auditor writes               | UI-driven                      | UNTESTED     | Database permission guard blocks writes; matrix test confirms no write grants          |
| Loading/empty/error states   | Present                        | COMPLETE     | Retained and generalized for role dashboard responses                                  |
| Automated tests              | Minimal                        | UNTESTED     | Redirect, menu, session guard, role removal, resource scope, and redaction tests added |
| Section Editor workspace     | Added by original commit       | OBSOLETE     | Legacy role is inactive and excluded from the eight default roles                      |
| Editorial Board workspace    | Added by original commit       | OBSOLETE     | Legacy role is inactive and excluded from the eight default roles                      |

## Current role routes

The exact eight default roles and routes are defined once in `packages/shared/src/permissions.ts`. Unknown, inactive, and unassigned roles resolve to `/access-pending`.
