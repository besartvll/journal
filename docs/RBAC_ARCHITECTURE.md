# RBAC Architecture

## Source of truth

PostgreSQL stores users, roles, permissions, user-role assignments, role-permission assignments, journal scope, primary-role state, active state, and the selected workspace on the user session.

Stable role keys and default permission definitions live in `@jms/shared`. Display labels are presentation data and are not used as authorization identifiers.

## Request flow

1. Login verifies the account and creates a database-backed session.
2. The access JWT contains only user identity and session identity.
3. `RbacGuard` verifies the token and loads the live session and active user.
4. The guard calculates effective permissions from all active assigned roles.
5. Controller permission decorators check the effective permission set.
6. Services apply journal, ownership, editor-assignment, reviewer-assignment, review-model, and production-stage rules.

Removing a role, deactivating a role assignment, revoking a session, or deactivating a user affects the next API request.

## Multi-role workspaces

`UserRole.primary` chooses the default workspace. `UserSession.activeRoleKey` persists a validated selection. `POST /api/auth/workspace` rejects unknown, inactive, or unassigned roles. Switching changes presentation context only; effective permissions continue to be the union of all active assignments.

`getDefaultWorkspaceRoute` is shared by authentication and the web client. It ignores inactive and unknown assignments and falls back to `/access-pending`.
