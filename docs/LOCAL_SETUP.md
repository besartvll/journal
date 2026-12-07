# Local Setup

1. Install Node.js 20.19+, 22.12+, or 24+ and npm 10+. This matches the installed Prisma 7 engine requirements.
2. Install Docker Desktop.
3. Copy `.env.example` to `.env` and replace development secrets before real use.
4. Install dependencies:

```bash
npm install
```

5. Generate the Prisma client:

```bash
npm run db:generate
```

6. Start local services. Docker remains supported, but Windows local PostgreSQL can be used without Docker Desktop:

```bash
docker compose up postgres redis minio mailpit
```

On Windows without Docker, set `DATABASE_URL` in `.env`, then run:

```powershell
npm run db:setup
```

7. Apply the checked-in migrations and seed only a new development database:

```bash
npm run db:deploy
npm run db:seed
```

For an existing database, create and verify a backup before migration and do not
run seed or reset. See `BACKUP_RESTORE.md`. For isolated functional tests, use
`compose.audit.yml` and `scripts/audit-local.mjs` as documented in README.

8. Start the app:

```bash
npm run dev
```

The root dev command starts the API on `3001` and the web app on `3000`.

Frontend: `http://localhost:3000`

API: `http://localhost:3001`

Health: `http://localhost:3001/health`

Swagger: `http://localhost:3001/docs`

## Seeded Development Users

Run `npm run db:seed` after migrations. The seed creates every default role and one development user per role for the Journal of Economy and its Applications.

All accounts use `SEED_USER_PASSWORD` when set, otherwise `ChangeMe123!`.

- `admin@example.org`
- `editor.in.chief@example.org`
- `managing.editor@example.org`
- `handling.editor@example.org`
- `section.editor@example.org`
- `board.member@example.org`
- `reviewer@example.org`
- `author@example.org`
- `production.editor@example.org`
- `auditor@example.org`

These credentials are development-only and must never be reused in production.
