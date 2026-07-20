# Local Setup

1. Install Node.js 20.11+ and npm 10+.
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

6. Start local services:

```bash
docker compose up postgres redis minio mailpit
```

7. Apply migrations once migrations are added, then seed:

```bash
npm run db:migrate
npm run db:seed
```

8. Start the app:

```bash
npm run dev
```

Frontend: `http://localhost:3000`

API: `http://localhost:4000`

Swagger: `http://localhost:4000/docs`
