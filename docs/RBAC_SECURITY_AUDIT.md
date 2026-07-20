# RBAC Security Audit

## Fixed In This Pass

- Refresh tokens are no longer intentionally exposed for frontend storage; login/register/refresh set an HttpOnly cookie.
- Protected API requests reject deactivated/deleted users even if they still hold an unexpired access token.
- Permission failures now return explicit 403 responses.
- User listing no longer returns password hashes, session records, reset tokens, or other sensitive internals.
- Manuscript list/detail access now supports author ownership, editor assignments, and reviewer assignments.
- Frontend route content is withheld until authentication and permission checks complete.

## Remaining High-Risk Work

- Email verification and password reset should use durable single-use token tables rather than the current minimal placeholder flow.
- Every write endpoint needs resource-level authorization regression coverage.
- File download authorization needs a dedicated IDOR test suite.
- Secondary pages for communications, audit, and review schedule should be fully converted to scoped API-backed tables.
