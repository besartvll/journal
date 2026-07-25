# Commit 92729aa Improvement Report

## 1. Original purpose

Commit `92729aa` introduced authenticated role workspaces, shared permissions, role APIs, dashboard routes, navigation, access-state pages, and seeded role users.

## 2. Original files

The commit changed 56 files across API authentication/RBAC/dashboard/manuscript/users/roles code, web auth/shell/dashboard/routes, shared permissions, database seed, tests, and documentation. The exact list is recorded by `git show --name-status 92729aa`.

## 3. Audit findings

Routes and real database queries existed, but role identity used display strings, workspace switching was client-only, dashboard behavior was mostly generic, permissions could remain stale in JWTs, and important resource checks were missing.

## 4. Security findings

Resolved findings include stale permissions, session/account status bypass, workspace spoofing, reviewer invitation/report IDOR, double-blind identity leakage, author-driven status transitions, and unscoped production access. See `COMMIT_92729AA_SECURITY_AUDIT.md`.

## 5. Role routing

Eight stable role keys map through shared `ROLE_DEFINITIONS` and `getDefaultWorkspaceRoute`. Inactive, unknown, and unassigned roles are ignored. The primary role and selected workspace are stored in PostgreSQL.

## 6. Authorization

The global guard recalculates effective permissions from all active database assignments on every request. Services add journal, ownership, assignment, blind-review, lock-state, and production-stage checks.

## 7. Dashboards

Seven explicit endpoints return real role-scoped metrics and records. `/dashboard/me` dispatches by the backend-validated active workspace.

## 8. Navigation

Route and menu metadata are centralized. The shell filters by active workspace and permission. Middleware blocks routes without a refresh cookie, and guarded layouts prevent protected content rendering while session state is unresolved.

## 9. Database

Migration `20260725000000_secure_rbac_workspaces` adds stable/active role fields, active/primary assignment fields, session workspace persistence, and indexes for active user-role and journal-role lookups. Legacy roles are marked inactive.

## 10. Tests added

Coverage was added for all role redirects, unknown/inactive role rejection, multi-role permission union, immediate role removal, revoked sessions, workspace spoofing, resource-scoped dashboards, double-blind redaction, and centralized navigation.

## 11. Test results

All 17 Jest suites passed with 60 tests:

- API: 12 suites, 30 tests.
- Web: 3 suites, 15 tests.
- Shared: 2 suites, 15 tests.

The Playwright suite passed 9 browser tests covering all eight seeded login redirects, permission-based menus, refresh restoration, logout, and protected-route blocking. The configured API end-to-end command currently has no discovered test file. Manual HTTP integration additionally verified all role dashboard endpoints, prohibited writes, unassigned workspace rejection, and one temporary multi-role switch with cleanup.

## 12. Build results

Lint, typecheck, Prisma validation, config/shared/database builds, API production build, and Next.js production build passed. Migration `20260725000000_secure_rbac_workspaces` applied and the seed completed. Prisma generation passed before migration; Prisma's automatic post-migration regeneration encountered a Windows DLL lock from the running API, with no schema change after the successful generation.

Local verification returned `200` for the web login page, authenticated dashboard page, API health, and all seven role-scoped dashboard endpoint families. Ports `3000` and `3001` remain active.

## 13. Commit hashes

- `f8dd529` - `fix(rbac): secure authenticated role workspaces`
- `fc05f03` - `docs(rbac): audit workspaces introduced by 92729aa`
- Browser end-to-end coverage commit recorded in the final branch log.

## 14. Branch

Local branch: `improve/rbac-workspaces-92729aa`. Push status: not pushed; explicit approval is required before exporting the commits to GitHub.

## 15. Pull request

Not created until the user explicitly approves exporting the local commits to GitHub.

## 16. Remaining noncritical limitations

- Browser coverage verifies workspace entry and session behavior; detailed in-workspace action journeys are not yet exhaustive.
- Several advanced administration screens named in the product brief do not yet have dedicated CRUD pages.
- Binary manuscript upload remains metadata-only in the current local submission workflow.
- Middleware checks cookie presence; authoritative authorization remains in the API and protected client layout.
