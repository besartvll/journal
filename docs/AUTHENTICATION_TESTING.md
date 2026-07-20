# Authentication Testing

Run focused tests:

```powershell
npm test --workspace @jms/api -- main.spec.ts health.controller.spec.ts auth.controller.spec.ts auth.service.spec.ts
npm test --workspace @jms/web -- api-client.test.ts
```

Run database setup and seed:

```powershell
npm run db:setup
```

Manual login verification:

1. Start backend: `npm run dev:api`
2. Start frontend: `npm run dev:web`
3. Open `http://localhost:3000/login`
4. Sign in with `admin@example.org` and `ChangeMe123!`
5. Confirm redirect to `/admin/dashboard`
6. Refresh the browser and confirm the session is restored
7. Log out and confirm protected routes redirect to login

Expected local auth endpoints:

- `GET http://localhost:3001/health`
- `POST http://localhost:3001/api/auth/login`
- `POST http://localhost:3001/api/auth/refresh`
- `GET http://localhost:3001/api/auth/me`
- `POST http://localhost:3001/api/auth/logout`
- `POST http://localhost:3001/api/auth/logout-all`
