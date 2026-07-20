# Troubleshooting

## Login Says The Journal Server Is Temporarily Unavailable

The backend is running, but it cannot connect to PostgreSQL. Check:

- `DATABASE_URL` points to `localhost:5432`.
- The database name is `journal_management`.
- The username and password in `DATABASE_URL` are valid.
- Migrations and seed have been applied with `npm run db:setup`.

## Login Says Unable To Connect To The Journal Server

The browser cannot reach the backend. Start the API on port `3001`:

```powershell
npm run dev:api
```

Confirm:

```powershell
Invoke-WebRequest http://localhost:3001/health/live
```

## CORS Preflight Fails

For local development:

```env
FRONTEND_URL=http://localhost:3000
CORS_ORIGINS=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:3001
```

Restart both apps after changing `.env`.
