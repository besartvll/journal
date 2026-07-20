# Authentication

The API uses JWT access tokens plus rotating refresh tokens.

- `POST http://localhost:3001/api/auth/login` validates the user, blocks inactive/locked accounts, records audit events, returns a short-lived access token, and sets `jms_refresh` as an HttpOnly cookie.
- `POST /api/auth/refresh` reads the HttpOnly refresh cookie, revokes the old session, creates a new session, and returns a fresh access token.
- `POST /api/auth/logout` revokes the refresh session and clears the cookie.
- `GET /api/auth/me` returns the authenticated user's effective roles, permissions, journal scope, and default dashboard redirect.

The web app keeps the access token in React state only. It restores sessions by calling refresh with `credentials: "include"` and does not persist tokens in browser storage.

Development accounts are seeded by `npm run db:seed`. All use the local-only password from `SEED_USER_PASSWORD` or `ChangeMe123!`.

The frontend reads `NEXT_PUBLIC_API_URL`, expected to be `http://localhost:3001` for local development. Browser requests are sent to `/api/...` on that host with `credentials: "include"`.

Local refresh cookies use `httpOnly: true`, `secure: false`, `sameSite: "lax"`, and `path: "/"`. When remember-me is enabled the cookie is persistent; otherwise it is scoped to the browser session.
