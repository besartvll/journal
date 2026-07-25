# RBAC Testing

## Automated coverage

- Shared tests verify all eight role routes, inactive/unknown-role rejection, the administrator permission union, and auditor read-only permissions.
- Guard tests verify multi-role effective permission union, immediate role-removal enforcement, and revoked-session rejection.
- Auth tests verify login redirect behavior, credential failure, database outage handling, and unassigned workspace rejection.
- Dashboard tests verify handling-editor assignment scope, reviewer identity scope, author ownership scope, and production journal/stage scope.
- Manuscript tests verify author confidentiality and double-blind reviewer redaction.
- File and decision tests verify assignment-scoped downloads, reviewer file visibility, and final-decision editor authority.
- Frontend tests verify workspace route metadata, permission-aware menus, and author-only submission navigation.
- Playwright verifies login redirects, workspace menus, refresh restoration for all eight seeded roles, logout, and protected-route blocking.
- Existing authentication, API client, health, security-header, workflow, user, review-schedule, and submission-wizard tests remain active.

## Local role accounts

The seed creates one verified account for each role. The password is provided through `SEED_USER_PASSWORD`; local development currently uses `ChangeMe123!`.

## Required verification

Run:

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build --workspace @jms/api
npm.cmd run build --workspace @jms/web
```

Then start the API on port `3001` and web app on `3000`, log in as every seeded role, verify the redirect and dashboard endpoint, refresh the page, switch any multi-role test account, and confirm prohibited direct API calls return `403` or `404`.

The browser suite contains 9 tests and runs with `npm.cmd run test:e2e --workspace @jms/web`.
