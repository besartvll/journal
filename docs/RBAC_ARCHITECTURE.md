# RBAC Architecture

RBAC is database-backed and permission-first.

- Roles and permissions are stored in `roles`, `permissions`, `user_roles`, and `role_permissions`.
- The shared code source of truth is `packages/shared/src/permissions.ts`.
- `packages/database/prisma/seed.ts` synchronizes default permissions and role assignments.
- Controllers use `@Permissions(...)`.
- `RbacGuard` verifies authentication, account active status, and effective permissions.
- Resource ownership is enforced in services, for example manuscript own/assigned/all scopes in `ManuscriptsService`.

Frontend route and menu visibility are usability controls only. Backend permissions remain the security boundary.
