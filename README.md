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

1. Install Node.js 20+ and Docker.
2. Copy `.env.example` to `.env` and replace secrets.
3. Start PostgreSQL locally or with Docker. The local database name is `journal_management`.
4. Install dependencies: `npm install`.
5. Generate Prisma client: `npm run db:generate`.
6. Create migrations: `npm run db:migrate`.
7. Apply `packages/database/prisma/manual-constraints.sql` as a follow-up migration.
8. Seed development data: `npm run db:seed`.
9. Start the API and web apps: `npm run dev`.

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
