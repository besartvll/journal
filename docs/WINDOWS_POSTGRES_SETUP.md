# Windows PostgreSQL Setup

Local development does not require Docker Desktop.

1. Install PostgreSQL for Windows, including command-line tools.
2. Copy `.env.example` to `.env`.
3. Set `DATABASE_URL` with your local PostgreSQL password:

```env
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/journal_management?schema=public
```

4. Run:

```powershell
npm run db:setup
```

The setup script checks `localhost:5432`, attempts to start a detected PostgreSQL Windows service, creates `journal_management` when permissions allow, validates Prisma, applies migrations, runs the seed, and verifies `admin@example.org`.

The script masks the database password in output. If authentication fails, update `DATABASE_URL` with the PostgreSQL password chosen during installation.
