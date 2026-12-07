# Journal Management System

Production-oriented monorepo for an academic journal platform replacing an Excel manuscript tracker. It covers manuscript submission, editorial screening, reviewer selection, peer review, revisions, decisions, communication logging, deadline reminders, reporting foundations, audit logging, and publication tracking.

## Stack

- Backend: Node.js, TypeScript, NestJS, PostgreSQL, Prisma, Redis, BullMQ, JWT, Nodemailer, Swagger.
- Frontend: Next.js, React, TypeScript, Tailwind CSS, React Hook Form, Zod, TanStack Query.
- Local services: PostgreSQL, Redis, MinIO-compatible object storage, Mailpit.

## Structure

```text
apps/
  api/        NestJS REST API
  web/        Next.js dashboard
packages/
  database/   Prisma schema, seed, database exports
  shared/     workflow rules, permissions, validation
  ui/         shared React UI primitives
  config/     environment validation
docs/         architecture and operating documentation
```

## Local Setup

1. Install a supported Node.js release (20.19+, 22.12+, or 24+) and Docker.
2. Copy `.env.example` to `.env` and replace secrets.
3. Start PostgreSQL locally or with Docker. The local database name is `journal_management`.
4. Install dependencies: `npm install`.
5. Generate Prisma client: `npm run db:generate`.
6. Apply the checked-in migrations to the new development database: `npm run db:deploy`.
7. Seed the new development database: `npm run db:seed`.
8. Start the API and web apps: `npm run dev`.

These setup/seed steps assume an empty development database. For an existing
database, verify a backup before deployment and do not reset or seed its data.
The manual constraints are already included in the initial migration.

Frontend: `http://localhost:3000`

Backend health: `http://localhost:3001/health`

Login API: `POST http://localhost:3001/api/auth/login`

Swagger is served from `http://localhost:3001/docs`.

## Seed Accounts

- `admin@example.org`
- `editor.in.chief@example.org`
- `managing.editor@example.org`
- `handling.editor@example.org`
- `section.editor@example.org`
- `board.member@example.org`
- `reviewer@example.org`
- `author@example.org`
- `production.editor@example.org`
- `auditor@example.org`
- `multi.role@example.org` (Author and Reviewer)

All seeded accounts use `SEED_USER_PASSWORD` when set, otherwise `ChangeMe123!`. These credentials are development-only and must not be reused in production.

## RBAC Documentation

- `docs/AUTHENTICATION.md`
- `docs/RBAC_ARCHITECTURE.md`
- `docs/ROLE_PERMISSION_MATRIX.md`
- `docs/RBAC_DASHBOARD_AUDIT.md`
- `docs/DASHBOARDS.md`
- `docs/NAVIGATION.md`
- `docs/USER_WORKSPACES.md`
- `docs/RBAC_SECURITY_AUDIT.md`
- `docs/FINAL_RBAC_COMPLETION_REPORT.md`
- `docs/COMMIT_92729AA_RBAC_AUDIT.md`
- `docs/COMMIT_92729AA_SECURITY_AUDIT.md`
- `docs/RBAC_TESTING.md`
- `docs/COMMIT_92729AA_IMPROVEMENT_REPORT.md`

## Manuscript Workflow Documentation

- `docs/MANUSCRIPT_CREATION_FAILURE_ROOT_CAUSE.md`
- `docs/MANUSCRIPT_CREATION_AUDIT.md`
- `docs/MANUSCRIPT_SUBMISSION_WORKFLOW.md`
- `docs/MANUSCRIPT_API.md`
- `docs/MANUSCRIPT_TESTING.md`
- `docs/FINAL_MANUSCRIPT_CREATION_REPORT.md`

## Validation

The repaired toolchain has been verified with:

```bash
npm run db:generate
npm run build
npm run typecheck
npm run lint
npm test --workspaces --if-present
```

Current verified result: build, typecheck, lint, Prisma validation/generation, local database migration, seed execution, Jest tests, and seeded-role dashboard API checks pass. Full browser automation for every role action remains required before production use. See `docs/COMMIT_92729AA_IMPROVEMENT_REPORT.md`.

## Platform audit and administration

See [the November 2026 audit](docs/ILIRIAS_PLATFORM_AUDIT_20261101.md) for current
evidence and remaining verification, rather than treating earlier completion
reports as proof for every workflow.

System administrators can manage sessions, login lockout policy and security
history at `/admin/settings/security`, and service probes, maintenance mode and
safe issue-publication retries at `/admin/settings/maintenance`. Authorization is
enforced by the API using the active System Administrator workspace. Password
complexity is fixed and shared with the frontend; JWT/session durations are
environment-managed and require a restart for newly issued tokens/sessions.

Use isolated infrastructure for mutating audit tests:

```powershell
docker compose -f compose.audit.yml up -d --wait
node scripts/audit-local.mjs prepare
node scripts/audit-local.mjs api
# In a second terminal:
node scripts/audit-local.mjs web
# In a third terminal:
node scripts/audit-local.mjs api-e2e
node scripts/audit-local.mjs e2e --workers=1
```

The runner fixes PostgreSQL/Redis/MinIO/Mailpit endpoints to the audit services and
clears external integration credentials. `prepare` migrates/seeds **only** the audit
database; it never uses the caller's `DATABASE_URL`. Test accounts use the
development-only password in that script. Do not point these tests at existing
application data. Windows PowerShell installations that block `npm.ps1` can run
the same package scripts through `npm.cmd` without changing execution policy.

For browser tests against an optimized build, stop the audit dev server, build
with `NEXT_PUBLIC_API_URL=http://localhost:13001`, then run
`node scripts/audit-local.mjs web-production`. Build and dev servers must not write
the same `.next` directory concurrently. The live browser suite requires one
worker because it changes shared maintenance and navigation settings.

On an **existing** database, take and verify an operator backup before applying
pending migrations with `npm run db:deploy`; do not run development reset or seed.
See [backup and recovery](docs/BACKUP_RESTORE.md). The original manual constraints
are already included in the initial migration. The audit adds no new schema
migration; the existing reviewer-scope and publication-integration migrations in
the current working version remain necessary for those features.

When building/restarting the regular integration-enabled deployment, preserve the
overlay:

```powershell
docker compose -f docker-compose.yml -f integrations.compose.yml build api web
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/restart-integrations.ps1
```

Do not run these deployment commands as part of the isolated test setup. No
production Crossref deposit or real ORCID profile update is required for local
verification.
