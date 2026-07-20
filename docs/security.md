# Security Notes

- Passwords are hashed with Argon2 and a deployment-specific pepper.
- Access tokens are short-lived JWTs; refresh tokens rotate and are stored hashed.
- RBAC is enforced in the API guard and mirrored in the UI.
- Prisma parameterizes database access and prevents SQL injection in normal queries.
- Helmet, CORS, validation pipes, whitelist DTO validation, rate limiting, and account lockout are configured.
- File downloads must use signed S3 URLs; direct storage URLs are not exposed.
- Double-blind mode requires reviewer-visible files to be separate anonymous files and identity metadata checks to run before reviewer access.
- Sensitive runtime values belong in environment variables, never source code.
- `audit_logs` should be append-only at the database permission layer in production.

## Backup and Restore

- Back up PostgreSQL with point-in-time recovery enabled.
- Replicate S3/MinIO buckets or use versioned object storage.
- Back up Redis only for delayed job recovery if the deployment requires it; reminder executions are deduplicated in PostgreSQL.
- Restore order: database, object storage, Redis queue state, then application services.
