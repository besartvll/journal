# Deployment

Current deployment assets:

- `apps/api/Dockerfile`
- `apps/web/Dockerfile`
- `docker-compose.yml`
- `.env.example`
- Environment validation in `packages/config`

Production checklist:

- Use managed PostgreSQL with tested migrations and backups.
- Use managed Redis or a persistent Redis deployment for BullMQ.
- Use private S3-compatible storage with signed URLs only.
- Use real SMTP credentials through secrets management.
- Set strong `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `PASSWORD_PEPPER`.
- Run `npm run db:generate`, migrations, seed/reference-data setup, `npm run lint`, `npm run typecheck`, `npm test --workspaces --if-present`, and `npm run build` in CI.
- Serve API and web over HTTPS.
- Restrict CORS to the production web origin.
- Enable centralized structured logs and alerting for failed jobs/emails.
