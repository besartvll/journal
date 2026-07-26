# Login Failure Root Cause

## Symptoms

- The frontend was reachable at `http://localhost:3000/login`.
- Login previously surfaced browser network text such as `Failed to fetch`.
- Later attempts showed the generic message `The server could not complete the sign-in request. Please try again.`
- PostgreSQL was inconsistent on `localhost:5432`, and Docker Desktop was unavailable.

## Reproduced Failures

- `POST /api/auth/login` could not complete because the backend and frontend were not aligned on the API host/port.
- The repository defaulted parts of the stack to API port `4000`, while the final local architecture requires API port `3001`.
- Local PostgreSQL was listening on `localhost:5432`, but the repository default `jms:jms` connection was rejected by the installed Windows PostgreSQL service.
- Rerunning the seed with the wrong `DATABASE_URL` failed before user rows could be updated.
- Auth session creation used `nanoid()` for `UserSession.id`, but the Prisma schema stores that field as a UUID.

## Root Causes

1. Frontend API URL drift: browser code could call an unavailable API origin.
2. Backend port drift: the API defaulted to `4000` instead of `3001`.
3. Database credential drift: local PostgreSQL did not match the repo's old Docker-oriented `jms:jms` credentials.
4. Seed drift: the temporary local default password was changed to `123456`; the official seed password is `ChangeMe123!`.
5. Session ID mismatch: auth sessions used non-UUID IDs for a UUID database column.
6. Error handling drift: frontend login collapsed database and network problems into a generic failure.

## Corrective Actions

- Standardized frontend `3000`, backend `3001`, PostgreSQL `5432`, and database `journal_management`.
- Centralized frontend fetches through `apps/web/lib/api-client.ts`.
- Configured credentialed CORS for `http://localhost:3000`.
- Restored official seeded password `ChangeMe123!`.
- Made seed reruns update existing seed-user password hashes, verify accounts, and revoke stale sessions.
- Replaced `nanoid()` session IDs with `crypto.randomUUID()`.
- Added `/health`, `/health/live`, `/health/ready`, and `/health/database`.
- Added `scripts/setup-local-windows.ps1` for non-Docker PostgreSQL setup.
