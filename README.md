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
3. Start services: `docker compose up postgres redis minio mailpit`.
4. Install dependencies: `npm install`.
5. Generate Prisma client: `npm run db:generate`.
6. Create migrations: `npm run db:migrate`.
7. Apply `packages/database/prisma/manual-constraints.sql` as a follow-up migration.
8. Seed development data: `npm run db:seed`.
9. Start the API and web apps: `npm run dev`.

Swagger is served from `http://localhost:4000/docs`.

## Seed Accounts

- `admin@example.org`
- `managing.editor@example.org`
- `author@example.org`

The seed hash is intentionally marked for development replacement. Create real passwords through registration/reset flows in a live environment.

## Validation

The repaired toolchain has been verified with:

```bash
npm run db:generate
npm run build
npm run typecheck
npm run lint
npm test --workspaces --if-present
```

Current verified result: build, typecheck, lint, Prisma generation, and 10 Jest tests pass. Docker Compose, database migrations, seed execution, and full browser/API end-to-end lifecycle testing remain required before production use. See `docs/AUDIT_FINAL_REPORT.md` and `docs/AUDIT_REQUIREMENTS_MATRIX.md`.
