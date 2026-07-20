# Testing

Current local verification commands:

- `npm run format:check`
- `npm run lint`
- `npm run typecheck`
- `npm test --workspaces --if-present`
- `npm run build`
- `npm run verify`

Added/updated coverage:

- Shared role-permission matrix completeness.
- Read-only auditor matrix restrictions.
- Safe user listing field selection.
- Submission wizard shared UI integration.
- Shared workflow identifier and author-order validation tests.
- Review schedule date/status tests.
- Security regression for author-facing manuscript redaction.

Configured but currently sparse:

- API e2e command: `npm run test:e2e --workspace @jms/api`
- Web e2e command: `npm run test:e2e --workspace @jms/web`

Full browser lifecycle e2e coverage remains required for production readiness.

Required next suites:

- Auth registration, verification, login, refresh rotation, logout, reset-token lifecycle.
- Manuscript submission drafts, final lock, author validation, concurrent ID generation.
- Reviewer invitation, accept/decline, assignment ownership, review submission.
- Decision, revision, production, publication lifecycle.
- File upload/access IDOR tests.
- Reminder job deduplication and retry tests.
- Browser e2e tests for the full manuscript lifecycle.
