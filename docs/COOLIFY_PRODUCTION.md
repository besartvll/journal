# Coolify production deployment

Use private repository besartvll/journal, branch main, Docker Compose build pack, base directory /, compose location /docker-compose.production.yml. The existing docker-compose.yml remains for local development.

## DNS and routes

Create A records to the Coolify node for journal, journal-api, journal-storage under vllnx.com. Start DNS-only, provision TLS at the origin, then enable Cloudflare Full (strict). Configure domains per service:

- web: https://journal.vllnx.com:3000
- api: https://journal-api.vllnx.com:3001
- storage: https://journal-storage.vllnx.com:9000

The storage API must be reachable by browsers for presigned PUT/GET requests. Route only the S3 port; never route SeaweedFS master, filer, volume or admin ports, do not cache signed requests, do not alter the signed host or query string, and keep the bucket private. DNS-only storage avoids Cloudflare upload size limits; secure the origin regardless. PostgreSQL and Redis have no domains or host port mappings. Redis requires its own password.

## Variables

Use .env.production.example as a checklist, not as real credentials. Generate distinct random hex secrets using openssl rand -hex 32. POSTGRES_PASSWORD and REDIS_PASSWORD must be URL-safe hex because Compose embeds it in DATABASE_URL. Keep PASSWORD_PEPPER stable and backed up. Use real authenticated SMTP (587 STARTTLS or 465 TLS) and a verified sender. Production uses SeaweedFS 4.56 with a bucket-scoped S3 identity (no anonymous access) because the legacy MinIO public images are no longer available. Review and scan the pinned image before real data use. Save variables in Coolify, never GitHub. Mark credentials runtime-only, not build variables. Optional ORCID integration requires registered client credentials and the callback https://journal-api.vllnx.com/api/auth/orcid/callback. Use a unique S3 access key (letters, digits, hyphen, underscore) and generated hex secret.

## Start and initialize

Deploy. API startup applies committed Prisma migrations and initializes system roles, permissions, country and JEL references without demo accounts. It exits if migration or reference setup fails. The demo seed refuses production. Check service health and logs.

Open the api container terminal in Coolify. Run the following in an interactive shell, supplying a real administrator email and a strong password (at least 16 characters). Do not save admin password in Coolify variables or shell history.

```sh
printf 'Admin email: '
read -r ADMIN_EMAIL
printf 'Admin password: '
stty -echo
read -r ADMIN_PASSWORD
stty echo
printf '\n'
export ADMIN_EMAIL ADMIN_PASSWORD
./node_modules/.bin/tsx packages/database/prisma/production-bootstrap.ts admin
unset ADMIN_EMAIL ADMIN_PASSWORD
```

This creates only the first global administrator, refuses an existing email or active admin and never resets existing credentials. Log in, change the initial password, configure the actual journal through the administrator UI, article types, sender settings and editorial roles. No fictional journal or manuscripts are inserted.

## Split-host authentication

The refresh cookie is deliberately host-only on journal-api.vllnx.com. Next.js middleware must not require it on journal.vllnx.com; the client session provider restores the session with credentialed API requests, and API guards enforce JWT, session and role permissions. Do not set COOKIE_DOMAIN to .vllnx.com to work around redirects. Verify login, dashboard navigation, reload and logout in a browser.

## Verification and release gates

- GET https://journal-api.vllnx.com/health/ready must return 200 with database, redis, storage all ok.
- GET https://journal.vllnx.com must return a working page.
- Test login, refresh, logout, permissions, signed upload/download/finalize with realistic files, email verification and delivery, and editor/reviewer workflows before real use.
- Swagger is disabled in production.
- Confirm no published database, Redis or console ports. Keep the Coolify deployment network isolated from unrelated tenants.
- Back up PostgreSQL and SeaweedFS data off-node and test restores; preserve Redis AOF and secrets securely. Set retention, monitor failures, rotate credentials deliberately. Volumes alone are not backups.
- Review image vulnerability scans, configure logging/alerts, and disable cache on storage. Test deployment in a restricted environment before exposing real manuscripts. The stack has not been validated on the target node just by committing these files.
