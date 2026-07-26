# Commit 92729aa Improvement Report

## 1. Original purpose

Commit `92729aa` introduced authenticated role workspaces, shared permissions, role APIs, dashboard routes, navigation, access-state pages, and seeded role users.

## 2. Original files

The commit changed 56 files across API authentication/RBAC/dashboard/manuscript/users/roles code, web auth/shell/dashboard/routes, shared permissions, database seed, tests, and documentation. The exact list is recorded by `git show --name-status 92729aa`.

## 3. Audit findings

Routes and real database queries existed, but role identity used display strings, workspace switching was client-only, dashboard behavior was mostly generic, permissions could remain stale in JWTs, and important resource checks were missing.

The 2026-07-26 follow-up audit found and repaired additional defects:

- Global Author assignments created during registration were rejected by draft creation because membership required an exact journal assignment.
- Review schedules could be queried outside a Handling Editor's assignment scope, and Reviewers could call the editorial schedule endpoint directly.
- Editorial screening reads and writes accepted cross-journal manuscript IDs.
- Users with communication-send permission could trigger the global reminder run.
- A broader secondary role could bypass double-blind manuscript and file redaction while the Reviewer workspace was active.
- Reviewer invitations did not reject a manuscript's own authors.
- Operational reports were not journal-scoped.
- Decision reads used legacy permissions and did not include assigned Handling Editor scope; journal-wide Editor-in-Chief approval still required a direct assignment.
- API environment loading depended on the process working directory.
- A stale startup refresh could overwrite a newer login, role switches could race into `/access-denied`, and live `401`/`403` responses did not refresh client session state.

## 4. Security findings

Resolved findings include stale permissions, session/account status bypass, workspace spoofing, reviewer invitation/report IDOR, double-blind identity leakage, author-driven status transitions, and unscoped production access. See `COMMIT_92729AA_SECURITY_AUDIT.md`.

The follow-up adds journal and assignment scopes to review schedules, screening, reports, and decisions; blocks self-review; keeps active Reviewer and Author file visibility isolated; restricts global reminder execution to system settings administrators; and synchronizes the browser session after authorization changes.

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

Coverage now includes all role redirects and real dashboard payloads, unknown/inactive role rejection, multi-role permission union and switching, immediate role removal, account deactivation, revoked sessions, workspace spoofing, Author draft create/save, resource-scoped dashboards and schedules, screening IDOR rejection, self-review rejection, double-blind manuscript/file redaction, Production-stage enforcement, Auditor read-only enforcement, Administrator data access, and centralized navigation.

## 11. Test results

All 19 unit-test suites passed with 72 tests:

- API: 14 suites, 42 tests.
- Web: 3 suites, 15 tests.
- Shared: 2 suites, 15 tests.

The database-backed API integration suite passed 18 tests. The Playwright suite passed 12 browser tests covering all eight seeded login redirects, permission-based menus, refresh restoration, logout, protected-route and API blocking, Auditor write rejection, and a persisted Author/Reviewer workspace switch.

Final test total: 102 passed and 0 failed.

## 12. Build results

Lint, repository typecheck, API production build, and Next.js production build passed. The updated development seed completed successfully. Changed files pass Prettier checking.

The repository-wide `npm run format:check` remains red because 137 pre-existing files outside this change do not match the current Prettier configuration.

Isolated local verification used this branch's API at `http://localhost:3101` and web app at `http://localhost:3102`; the pre-existing service on port `3000` belongs to another checkout.

## 13. Commit hashes

- `f8dd529` - `fix(rbac): secure authenticated role workspaces`
- `fc05f03` - `docs(rbac): audit workspaces introduced by 92729aa`
- `bb42a35` - `test(rbac): verify role workspaces in browser`
- `fa0e9e8` - `fix(rbac): enforce resource-scoped authorization`
- `4408373` - `fix(web): stabilize authenticated workspace sessions`

## 14. Branch

Local branch: `improve/rbac-workspaces-92729aa`. The branch tracks `origin/improve/rbac-workspaces-92729aa`; commits `fa0e9e8` and `4408373` are local and not pushed.

## 15. Pull request

No pull request was created by this follow-up audit.

## 16. Remaining noncritical limitations

- Browser coverage verifies workspace entry, menus, refresh, logout, direct-route blocking, Auditor mutation blocking, and role switching; detailed in-workspace editorial action journeys are not yet exhaustive.
- Several advanced administration screens named in the product brief do not yet have dedicated CRUD pages.
- Binary manuscript upload remains metadata-only in the current local submission workflow.
- Middleware checks cookie presence; authoritative authorization remains in the API and protected client layout.
