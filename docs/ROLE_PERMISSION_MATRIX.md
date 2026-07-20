# Role Permission Matrix

Source of truth: `packages/shared/src/permissions.ts`.

The application stores roles and permissions in PostgreSQL and seeds this matrix through `packages/database/prisma/seed.ts`. Permission checks are enforced by the global NestJS `RbacGuard`; frontend navigation only mirrors those permissions for usability.

| Role                   | Permission groups                                                                                                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| System Administrator   | All permissions, including users, roles, settings, audit, reports, production, journals, manuscripts, reviews, communications, and sessions                                                         |
| Editor-in-Chief        | All editorial manuscript access, editor assignment, reviewer operations, confidential review visibility, decisions, revisions, communications, production visibility, reports, audit, settings view |
| Managing Editor        | Editorial operations, screening, editor assignment, reviewer management, reviews, decisions, revisions, communications, production visibility, operational/editorial reports                        |
| Handling Editor        | Assigned manuscripts, reviewer matching/assignment, assigned reviews, confidential reviewer comments, recommendations, revisions, communications                                                    |
| Section Editor         | Section/assigned manuscripts, assigned reviews, confidential comments, recommendations, editorial reports                                                                                           |
| Editorial Board Member | Assigned manuscripts, assigned reviews, recommendations                                                                                                                                             |
| Reviewer               | Assigned manuscripts, assigned reviews, submit review                                                                                                                                               |
| Author                 | Create/update/submit own manuscripts, manage own author profile, view own manuscripts, withdraw where permitted, revisions, decisions, communications                                               |
| Production Editor      | Accepted/production manuscripts, production and publication management, production communications                                                                                                   |
| Read-only Auditor      | Read-only manuscript history, reviews, decisions, communications, reports, audit logs, settings view                                                                                                |

## Permission Identifier Catalog

The catalog includes the requested granular identifiers:

- Authentication: `auth.login`, `auth.logout`, `auth.manage_sessions`
- Users: `users.view`, `users.create`, `users.update`, `users.deactivate`, `users.assign_roles`
- Roles: `roles.view`, `roles.create`, `roles.update`, `roles.delete`, `roles.assign_permissions`
- Journals: `journals.view`, `journals.manage_settings`
- Manuscripts: `manuscripts.create`, `manuscripts.view_own`, `manuscripts.view_assigned`, `manuscripts.view_all`, `manuscripts.update_draft`, `manuscripts.submit`, `manuscripts.screen`, `manuscripts.assign_editor`, `manuscripts.withdraw`, `manuscripts.archive`
- Authors: `authors.view`, `authors.manage_own`, `authors.manage_all`
- Reviewers: `reviewers.view`, `reviewers.create`, `reviewers.update`, `reviewers.match`, `reviewers.assign`, `reviewers.blacklist`
- Reviews: `reviews.view_assigned`, `reviews.submit`, `reviews.view_author_comments`, `reviews.view_confidential_comments`, `reviews.reopen`, `reviews.manage_forms`
- Decisions: `decisions.recommend`, `decisions.create`, `decisions.approve`, `decisions.send`, `decisions.view`
- Revisions: `revisions.request`, `revisions.submit`, `revisions.view`, `revisions.manage`
- Communications: `communications.view`, `communications.create`, `communications.send`, `communications.view_delivery_status`
- Production: `production.view`, `production.manage`, `publication.manage`
- Reports: `reports.view_operational`, `reports.view_editorial`, `reports.view_sensitive`, `reports.export`
- Audit and settings: `audit.view`, `settings.view`, `settings.manage`

## Current Verification

- Matrix completeness is tested in `packages/shared/src/permissions.spec.ts`.
- Read-only auditor write restrictions are covered at the matrix level.
- API route enforcement is handled by `@Permissions(...)` metadata and the global `RbacGuard`.
