# Testing

Verified in this phase:

- `npm run build`: PASS.
- `npm run typecheck`: PASS.
- `npm run lint`: PASS.
- `npm test --workspaces --if-present`: PASS, 10 tests.
- `npm run db:generate`: PASS.

Existing coverage:

- Shared workflow identifier and author-order validation tests.
- Review schedule date/status tests.
- Security regression for author-facing manuscript redaction.

Required next suites:

- Auth registration, verification, login, refresh rotation, logout, reset-token lifecycle.
- Manuscript submission drafts, final lock, author validation, concurrent ID generation.
- Reviewer invitation, accept/decline, assignment ownership, review submission.
- Decision, revision, production, publication lifecycle.
- File upload/access IDOR tests.
- Reminder job deduplication and retry tests.
- Browser e2e tests for the full manuscript lifecycle.
