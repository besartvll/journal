# Authentication

The API uses JWT access tokens plus rotating refresh tokens.

- `POST /api/auth/login` validates the user, blocks inactive/locked accounts, records audit events, returns a short-lived access token, and sets `jms_refresh` as an HttpOnly cookie.
- `POST /api/auth/refresh` reads the HttpOnly refresh cookie, revokes the old session, creates a new session, and returns a fresh access token.
- `POST /api/auth/logout` revokes the refresh session and clears the cookie.
- `GET /api/auth/me` returns the authenticated user's effective roles, permissions, journal scope, and default dashboard redirect.

The web app keeps the access token in React state only. It restores sessions by calling refresh with `credentials: "include"` and does not persist tokens in browser storage.

Development accounts are seeded by `npm run db:seed`. All use the local-only password from `SEED_USER_PASSWORD` or `ChangeMe123!`.
