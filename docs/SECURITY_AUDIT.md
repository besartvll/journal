# Security Audit

Audit date: 2026-07-20

## Findings

| ID | Severity | Area | Finding | Evidence | Status |
| --- | --- | --- | --- | --- | --- |
| SEC-01 | High | Double-blind access control | Author manuscript detail responses exposed reviewer assignments and editor-only communications. | `ManuscriptsService.findOne` included `reviewerAssignments`, `communications`, and `decisions` for all permitted readers. | FIXED in this phase by author redaction and regression test. |
| SEC-02 | High | Password reset | Password reset uses a JWT signed with the access-token secret and lacks single-use persistence/revocation. | `AuthService.resetPassword`, no reset-token table. | OPEN |
| SEC-03 | High | Invitation security | Reviewer invitation responses are not bound to secure expiring invitation tokens. | `ReviewerAssignmentsService.respond` accepts assignment id plus authenticated user object. | OPEN |
| SEC-04 | High | File access | File signed URL, MIME validation, checksum enforcement, and IDOR tests are incomplete. | `ManuscriptFile` exists, file workflow is not fully implemented. | OPEN |
| SEC-05 | Medium | Identifier integrity | Manuscript and reviewer assignment IDs are generated from counts, which is not concurrency safe. | `ManuscriptsService.submit`, `ReviewerAssignmentsService.invite`. | OPEN |
| SEC-06 | Medium | Audit integrity | Audit logs are application-created but not database-enforced append-only. | `AuditLog` model and controller. | OPEN |
| SEC-07 | Medium | Role enforcement | RBAC guard checks permissions, but resource ownership/assignment checks are incomplete across endpoints. | `RbacGuard`, thin Prisma controllers. | OPEN |
| SEC-08 | Medium | Frontend trust | Several pages show static data and are not connected to authenticated APIs. | Static arrays in `apps/web/app/page.tsx`, manuscripts, review schedule. | OPEN |
| SEC-09 | Informational | Toolchain | Build and lint were initially broken, reducing audit reliability. | Initial failed `npm run build`, `npm run lint`, `npm test`. | FIXED |
| SEC-10 | High | Dependencies | `npm audit --audit-level=high` reports 8 high vulnerabilities across `glob`, `lodash`, `multer`, `nodemailer`, `picomatch`, `tmp`, and transitive build/framework packages. Most suggested fixes require breaking major upgrades. | Verified with `npm audit --audit-level=high` on 2026-07-20. | OPEN |

## Sensitive Data Handling

Passwords and refresh tokens are hashed with Argon2. Audit log entries currently accept arbitrary JSON values; future work must centralize redaction for passwords, tokens, SMTP credentials, storage credentials, and confidential reviewer content.

## Dependency Audit

`npm audit --audit-level=high` currently fails because high-severity advisories remain. The safe remediation path is a dependency-upgrade phase with NestJS, Next.js, Nodemailer, and related transitive packages upgraded together, followed by full build, API, and e2e regression testing. `npm audit fix --force` was not applied in this phase because it proposes breaking framework upgrades.
