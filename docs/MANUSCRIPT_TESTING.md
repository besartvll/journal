# Manuscript Testing

## Manual Verification Performed

1. Logged in as `author@example.org`.
2. Sent draft request to `POST /api/manuscripts`.
3. Verified persisted DRAFT manuscript and version.
4. Sent draft update to `PATCH /api/manuscripts/:id`.
5. Sent final submission to `POST /api/manuscripts/:id/submit`.
6. Verified PostgreSQL rows for manuscript, version, authors, files, communication log, status history, and audit log.
7. Verified duplicate final submission/edit attempt returns `409`.
8. Verified read-only auditor cannot create manuscripts and receives `403`.

## Automated Tests Run

```text
npm.cmd run test --workspace @jms/api -- manuscripts.service.spec.ts
npm.cmd run test --workspace @jms/web -- submission-wizard.test.tsx
npm.cmd run test --workspace @jms/shared
npm.cmd run build --workspace @jms/api
npm.cmd run build --workspace @jms/web
```

## Remaining Test Expansion

The next high-value tests are full database integration tests around `POST /api/manuscripts`, `PATCH /api/manuscripts/:id`, and `POST /api/manuscripts/:id/submit`, plus Playwright coverage through the authenticated wizard.
