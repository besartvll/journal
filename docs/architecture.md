# Architecture

The application is a TypeScript monorepo:

- `apps/api`: NestJS REST API with Swagger, RBAC guard, Prisma access, BullMQ queues, and feature modules.
- `apps/web`: Next.js App Router frontend with Tailwind CSS and shared UI package.
- `packages/database`: Prisma schema, Prisma client export, seed script.
- `packages/shared`: workflow, permissions, and validation helpers.
- `packages/config`: environment validation with Zod.
- `packages/ui`: shared React UI primitives.

Runtime services are PostgreSQL, Redis, MinIO-compatible S3 storage, and Mailpit/SMTP. The architecture is suitable for the requested stack, but production readiness depends on completing resource-level authorization, migrations, file storage, frontend API integration, background email workers, and e2e tests.
