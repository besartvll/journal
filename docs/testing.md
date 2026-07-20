# Testing Guide

Required suites:

- Unit tests for shared workflow and validation rules.
- API tests for auth, RBAC, manuscript access, communication logging, reminders.
- Database constraint tests for corresponding author, author order, duplicate reviewer assignments.
- Email-template rendering tests.
- File-access tests for signed URLs and double-blind visibility.
- Playwright end-to-end tests for submission, reviewer response, review submission, decision letter sending.

Implemented starter tests:

- `packages/shared/src/workflow.spec.ts`
- `apps/api/test/security.spec.ts`
- `apps/api/src/modules/review-schedule/review-schedule.service.spec.ts`

Run with:

```bash
npm test
npm run test:e2e --workspace @jms/web
```
