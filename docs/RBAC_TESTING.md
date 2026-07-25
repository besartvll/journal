# RBAC Testing

## Automated coverage

- Shared tests verify all eight role routes, inactive/unknown-role rejection, the administrator permission union, and auditor read-only permissions.
- Guard tests verify multi-role effective permission union, immediate role-removal enforcement, and revoked-session rejection.
- Auth tests verify login redirect behavior, credential failure, database outage handling, unassigned workspace rejection, and persisted multi-role switching.
- Dashboard tests verify handling-editor assignment scope, reviewer identity scope, author ownership scope, and production journal/stage scope.
- Manuscript tests verify global Author journal access, ownership, author confidentiality, and multi-role double-blind Reviewer redaction.
- File, decision, screening, schedule, and reviewer-assignment tests verify assignment/journal scope, active-workspace visibility, final-decision authority, cross-journal ID rejection, and self-review rejection.
- Frontend tests verify workspace route metadata, permission-aware menus, and author-only submission navigation.
- API integration verifies all role redirects and dashboard payloads, prohibited direct APIs, workspace spoofing, Administrator access, Auditor read-only behavior, double-blind responses, production-stage restrictions, role removal, account deactivation, multi-role switching, and global Author draft create/save.
- Playwright verifies all eight redirects, workspace menus, refresh restoration, logout, direct route/API denial, Auditor mutation denial, and persisted multi-role switching.
- Existing authentication, API client, health, security-header, workflow, user, review-schedule, and submission-wizard tests remain active.

## Local role accounts

The seed creates one verified account for each role plus `multi.role@example.org` with Author and Reviewer assignments. The password is provided through `SEED_USER_PASSWORD`; local development currently uses `ChangeMe123!`.

## Required verification

Run:

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:e2e --workspace @jms/api -- --runInBand
npm.cmd run build --workspace @jms/api
npm.cmd run build --workspace @jms/web
npm.cmd run test:e2e --workspace @jms/web
```

Then start the API on port `3001` and web app on `3000`, log in as every seeded role, verify the redirect and dashboard endpoint, refresh the page, switch any multi-role test account, and confirm prohibited direct API calls return `403` or `404`.

Current results: 72 unit tests, 18 API integration tests, and 12 Playwright tests pass.
