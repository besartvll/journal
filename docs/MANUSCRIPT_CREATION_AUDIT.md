# Manuscript Creation Audit

## Frontend

- Submission wizard: BROKEN -> repaired. It previously displayed a local alert and did not call the API.
- New manuscript page: PARTIAL -> connected through the repaired wizard.
- Form state: PARTIAL -> now preserves state after failed API requests.
- React Hook Form configuration: PARTIAL -> now maps fields to API contracts.
- Zod schema: PARTIAL -> separated draft-friendly form validation from backend final validation.
- API client: COMPLETE for request prefix, credentials, JSON parsing.
- Mutation hooks: MISSING -> implemented directly with centralized `authFetch`.
- Loading states: PARTIAL -> saving/submitting states added.
- Error states: PARTIAL -> user-facing save/submit errors added.
- Success navigation: PARTIAL -> submission redirects to manuscript register.
- File upload component: PARTIAL -> file metadata is linked to the manuscript version; binary S3 upload remains a later hardening item.
- Author management: PARTIAL -> corresponding author and ordered coauthor parsing added.
- Article type selection: BROKEN -> repaired through `GET /api/journals`.
- Keywords/JEL fields: BROKEN -> repaired as arrays.
- Ethical declarations: PARTIAL -> persisted into manuscript metadata and validated on final submit.

## Backend

- Manuscripts controller: BROKEN -> repaired with draft, update, and submit endpoints.
- Manuscripts service: BROKEN -> repaired transactional draft/update/submit workflow.
- DTOs: BROKEN -> added draft/update contracts and accepted `jelClassifications`.
- Validation pipes: COMPLETE, with DTO-specific behavior.
- Authentication guard: COMPLETE.
- Permission guard: COMPLETE for endpoint permissions.
- Ownership checks: PARTIAL -> draft edit/submit ownership enforced.
- Journal membership checks: PARTIAL -> enforced on draft creation.
- Manuscript ID generation: INSECURE -> protected with PostgreSQL advisory transaction lock.
- Version ID generation: PARTIAL -> generated once from the locked manuscript ID and version number.
- Author relationship logic: PARTIAL -> submitting author linked on draft; ordered authors validated on final.
- File relationship logic: PARTIAL -> metadata rows linked to manuscript version.
- Status transition logic: PARTIAL -> DRAFT to SUBMITTED implemented with history.
- Audit logging: PARTIAL -> draft create, draft update, submit are transaction-scoped.

## Database

- Manuscript model: COMPLETE for current workflow.
- ManuscriptVersion model: COMPLETE for immutable locked submission version.
- ManuscriptAuthor model: COMPLETE with ordering/corresponding author constraints.
- Author/User relations: COMPLETE for submitting author link.
- Journal relation: COMPLETE.
- ArticleType relation: COMPLETE.
- File model: PARTIAL pending binary object upload integration.
- Status enums: COMPLETE for DRAFT/SUBMITTED.
- Unique constraints: PARTIAL; unique IDs exist, sequence generation now uses advisory lock.
- Foreign keys: COMPLETE for touched workflow.
- Required/optional fields: PARTIAL; draft-compatible optionality handled in service.
- Indexes: PARTIAL but sufficient for current workflow.
- Migrations: PARTIAL; no schema migration was required for this repair.
