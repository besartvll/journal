# API

Swagger is configured in `apps/api/src/main.ts` and served at `/docs` when the API runs.

Primary modules:

- `auth`: register, login, refresh, logout, forgot/reset password.
- `users`: user administration.
- `journals`: journal metadata.
- `manuscripts`: submission, listing, detail, status changes.
- `reviewers`: reviewer database.
- `reviewer-assignments`: invitations and responses.
- `review-schedule`: derived deadline status.
- `decisions`: editorial decisions and revision requests.
- `communications`: communication log.
- `reminders`: reminder scheduling and execution.
- `operations`: screening, files, reports, settings, production.
- `audit`: audit log access.

Audit result: controllers are present and Swagger decorators exist, but some endpoints are thin Prisma passthroughs. Next phases must add uniform error responses, idempotency where needed, resource-level authorization tests, and complete DTO coverage.
