# Deployment

Deployment must run the same gates as local verification:

- Install dependencies with npm.
- Run Prisma generation and validation.
- Apply migrations with `npm run db:deploy`.
- Seed only approved nonproduction environments with `npm run db:seed`.
- Run `npm run verify`.
- Build API and web Docker images where Docker is available.

Required runtime security settings:

- `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` must be unique, high-entropy values.
- `PASSWORD_PEPPER` must be stored as a secret.
- `WEB_APP_URL` must match the production web origin so credentialed CORS works.
- TLS must be enabled so HttpOnly refresh cookies are transmitted securely.
- Use managed PostgreSQL with tested migrations and backups.
- Use managed Redis or a persistent Redis deployment for BullMQ.
- Use private S3-compatible storage with signed URLs only.
- Use real SMTP credentials through secrets management.
- Restrict CORS to the production web origin.
- Enable centralized structured logs and alerting for failed jobs and failed emails.
