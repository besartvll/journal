# Phase 2 Test Guide

## Prerequisites

- Node.js and npm versions accepted by the root `package.json`.
- PostgreSQL available at the configured `DATABASE_URL`.
- Redis or Memurai available at the configured `REDIS_URL`.
- S3-compatible object storage for manual browser upload testing.
- Environment values from `.env.example`, including JWT secrets and optional
  `PASSWORD_PEPPER`.

## Setup And Validation

```powershell
npm.cmd ci
npm.cmd run db:generate
npm.cmd run db:deploy
npm.cmd run db:seed
npm.cmd run db:seed
npm.cmd run build --workspace=@jms/shared
npm.cmd run build --workspace=@jms/database
npm.cmd run build --workspace=apps/api
npm.cmd run build --workspace=apps/web
npm.cmd run format:check
npm.cmd run lint
npm.cmd test
npm.cmd run test:e2e --workspace=apps/api -- --runInBand phase2-workflow.e2e-spec.ts
npm.cmd run test:e2e --workspace=apps/api -- --runInBand rbac.e2e-spec.ts
npm.cmd run test:e2e --workspace=apps/web
```

The API workflow E2E inserts finalized file rows after creating the manuscript
because S3 `HeadObject` is an external integration boundary. It still exercises
submission validation, editorial file approval, Reviewer list filtering, and
direct signed-URL denial for title-page and identifying files. Use the manual
scenario below to verify browser-to-object-store PUT and finalization.

Running the seed twice verifies that the local official JEL XML import is
idempotent. The expected table state is 1,015 unique codes: 20 level 1, 139
level 2, and 856 level 3. `A10` must have parent `A1`, `B21` parent `B2`, and
`C38` parent `C3`.

## Seed Accounts

Default password: `SEED_USER_PASSWORD`, or `ChangeMe123!` when the variable is
unset.

| Role                       | Email                           |
| -------------------------- | ------------------------------- |
| System Administrator       | `admin@example.org`             |
| Editor-in-Chief            | `editor.in.chief@example.org`   |
| Managing Editor            | `managing.editor@example.org`   |
| Handling Editor            | `handling.editor@example.org`   |
| Reviewer                   | `reviewer@example.org`          |
| Author                     | `author@example.org`            |
| Production Editor          | `production.editor@example.org` |
| Read-only Auditor          | `auditor@example.org`           |
| Multi-role Author/Reviewer | `multi.role@example.org`        |

## Manual Scenario

1. Sign in as Author and verify redirect to `/author/dashboard`.
2. Open `/manuscripts/new`, select two to five level 3 JEL codes, complete
   metadata and declarations, add coauthors, and upload separate anonymous
   manuscript and title-page files.
3. Enter a valid ORCID in compact or URL form and verify canonical formatting.
   Save a draft with one JEL code, refresh, and confirm both values are restored.
   Add a second JEL code and submit the manuscript.
4. Sign in as Managing Editor, open `/editor/submissions`, and open the record.
5. Complete screening. Test return-for-correction once, resubmit as Author, and
   then complete a passing screening.
6. Assign the seeded Handling Editor.
7. Sign in as Handling Editor, open `/handling-editor/manuscripts`, start the
   review round, search Reviewers, and invite at least two.
8. Accept as Reviewer 1. Decline as Reviewer 2 with a reason. As Handling
   Editor, select an additional Reviewer and replace the declined assignment.
9. Accept as the replacement Reviewer and verify the manuscript becomes
   `UNDER_REVIEW` only after two acceptances.
10. From each accepted Reviewer assignment, confirm that only approved
    anonymous files appear. Attempting a known title-page URL must return 404.
11. Save and refresh a report draft. Submit both final reports and verify each
    is read-only.
12. Verify the manuscript and round become `REVIEWS_COMPLETED` after the second
    valid final report.
13. Verify notification UI, communication records, email attempts, audit logs,
    and status history for the workflow actions.

## Expected Startup Signals

The API must report `Found 0 errors` in watch mode and
`Nest application successfully started`. `/health` must report PostgreSQL
and Redis readiness. The web app must load the role routes without console or
runtime errors.

## Phase 3 Exclusion

Do not continue from `REVIEWS_COMPLETED` into recommendation, decision,
revision, acceptance, production, proof, publication, DOI, or Crossref testing
as part of Phase 2.
