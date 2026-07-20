# Architecture

The application is a TypeScript monorepo:

- `apps/api`: NestJS REST API with Swagger, RBAC guard, Prisma access, BullMQ queues, and feature modules.
- `apps/web`: Next.js App Router frontend with Tailwind CSS and shared UI package.
- `packages/database`: Prisma schema, Prisma client export, seed script.
- `packages/shared`: workflow, permissions, and validation helpers.
- `packages/config`: environment validation with Zod.
- `packages/ui`: shared React UI primitives.

## Shared UI Package

`packages/ui` is consumed by the web app as the workspace package `@jms/ui`. The package exports its source entrypoint through `package.json`:

- `exports["."]` resolves to `./src/index.tsx`.
- `type` is `module`, so the package is treated consistently as ESM.
- `npm run build --workspace @jms/ui` performs TypeScript checking only and does not emit `packages/ui/dist`.

The Next.js app compiles the package source directly with `transpilePackages: ["@jms/ui", "@jms/shared"]` in `apps/web/next.config.mjs`. Application code should import shared primitives from `@jms/ui`, never from `packages/ui/dist`, so stale generated artifacts and development-only React Refresh code cannot become production package inputs.

Runtime services are PostgreSQL, Redis, MinIO-compatible S3 storage, and Mailpit/SMTP. The architecture is suitable for the requested stack, but production readiness depends on completing resource-level authorization, migrations, file storage, frontend API integration, background email workers, and e2e tests.
