# Deployment Guide

## Production Checklist

- Replace all secrets in `.env`.
- Use managed PostgreSQL with backups and SSL.
- Use managed Redis or a persistent Redis deployment for BullMQ.
- Use S3-compatible object storage with bucket policies disabled for public reads.
- Configure SMTP credentials and verified sender domains.
- Run Prisma migrations in CI/CD before starting API instances.
- Run `manual-constraints.sql` as a follow-up migration for PostgreSQL partial indexes.
- Serve the API behind TLS with strict CORS.
- Serve the Next.js app behind TLS and configure `NEXT_PUBLIC_API_URL`.
- Enable centralized structured log collection.
- Create database-level protections for immutable audit logs and decision snapshots.

## Local Docker

```bash
docker compose up --build
```

Services:

- API: `http://localhost:4000`
- Swagger: `http://localhost:4000/docs`
- Web: `http://localhost:3000`
- Mailpit: `http://localhost:8025`
- MinIO console: `http://localhost:9001`
