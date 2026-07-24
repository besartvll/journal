# Final Manuscript Creation Report

## Initial Symptom

The authenticated submission page opened, but manuscript creation did not persist records. Save draft generated no HTTP request, and final submission only displayed a local alert.

## Root Cause

The frontend wizard was disconnected from the API, while the backend `POST /api/manuscripts` endpoint only supported immediate final submission with a strict final DTO. Normal draft payloads were rejected with 400 validation errors.

## Frontend Corrections

- Connected the wizard to `authFetch`.
- Loaded journals/article types from the API.
- Added Save draft, Back, Next, and Submit manuscript behavior.
- Added saving/submitting disabled states.
- Added success and error messages.
- Added file metadata capture.
- Added final redirect to manuscript register after backend-confirmed submission.

## Backend Corrections

- Added draft creation DTO.
- Added update DTO.
- Changed `POST /api/manuscripts` to create a DRAFT.
- Added `PATCH /api/manuscripts/:id`.
- Added `POST /api/manuscripts/:id/submit`.
- Added ownership and editable-status checks.

## Database Corrections

- No schema change was required.
- Manuscript ID generation now runs under a PostgreSQL advisory transaction lock.
- Draft creation transaction writes manuscript, version, author relation, status history, and audit log.

## Author-Validation Corrections

- Draft creation links the submitting user as the initial corresponding author.
- Final submission enforces exactly one corresponding author, unique authors, unique order, and sequential order.

## File-Upload Corrections

- Draft update links validated manuscript file metadata to the current manuscript version.
- Full binary S3 upload remains a noncritical limitation.

## Status-Workflow Corrections

- `DRAFT -> SUBMITTED` is implemented through a dedicated submit action.
- Submitted versions are locked.
- Duplicate submission/edit returns `409`.

## Tests Added

- Updated `submission-wizard.test.tsx` for the connected wizard controls.
- Existing manuscript redaction and shared workflow tests continue to pass.

## Test Results

- API targeted manuscript test: passed.
- Web submission wizard test: passed.
- Shared package tests: passed.
- Full Jest workspaces: passed, 12 suites and 30 tests.
- Local API workflow verification: passed.

## Build Results

- Backend production build: passed.
- Frontend production build: passed.
- Typecheck: passed.
- Lint: passed.
- Prisma validate: passed with `DATABASE_URL` set.
- Prisma generate: blocked by a running API process holding `query_engine-windows.dll.node`.

## CI Result

Not checked yet. GitHub CLI is not currently available; the install attempt timed out while `winget` remained running.

## Commit Hashes

- `49a7afc` - `fix(manuscripts): persist drafts and submissions`

## Branch Pushed

Pending push from `agent/auth-local-login-repair`.

## Pull Request URL

Pending. GitHub CLI installation/authentication is required to open or inspect a PR from this environment.

## Remaining Noncritical Limitations

- Binary file upload to S3/MinIO should be implemented as a true multipart upload flow.
- Full Playwright authenticated e2e coverage should be added once test database reset automation is stabilized.
