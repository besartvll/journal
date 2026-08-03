# Phase 1 Editorial Workflow Audit

**Project:** Journal of Economy and its Applications (JEA) Journal Management System

**Audit scope:** Repository and target-architecture audit only

**Audit date:** 2026-08-03
**Evidence rule:** `EXISTING`, `PARTIAL`, `DISCONNECTED`, `MISSING`, and `PROPOSED` describe repository evidence, not production certification.

## 1. Executive Summary

The repository is a coherent npm monorepo with a NestJS API, Next.js workspace UI, PostgreSQL/Prisma data layer, Redis/BullMQ jobs, S3 signed-download support, eight seeded roles, session-bound JWT authentication, resource-scoped manuscript queries, workflow tables, and a useful baseline of unit, API integration, and Playwright tests. These are **EXISTING** foundations and should be reused rather than replaced.

The system is not yet an integrated Author-to-Publication platform. The strongest implemented path is authentication and role workspaces, followed by Author draft creation/submission and Reviewer invitation/report storage. Most later workflow areas are **PARTIAL** or **DISCONNECTED**: screening writes status directly, no API assigns a Handling Editor, no first-class Handling Editor recommendation exists, review rounds are not modeled, revised versions cannot be submitted, production does not drive manuscript status or proof approval, and publication models have no service, API, or public UI.

The highest security risk is active-role authorization. `RbacGuard.canActivate` and `AuthService.serializeUser` aggregate permissions from every active assigned role while separately storing `activeRoleKey`. A multi-role user therefore retains the union of all role permissions after switching workspaces. Resource checks mitigate some endpoints, but the backend does not consistently enforce the selected role as the effective role. This conflicts with workspace isolation and can expose broader actions than the active role should have.

Strict double-blind review is also incomplete. `FilesController` filters by `FileVisibility`, and `redactManuscriptForBlindReviewer` removes obvious author relations, but the current submission UI records file metadata only, assigns every submitted file `EDITOR_ONLY`, does not require a separate `ANONYMOUS_MANUSCRIPT` and `TITLE_PAGE`, performs no embedded metadata sanitization, and allows any active reviewer assignment to satisfy manuscript access before invitation acceptance. `ManuscriptVersion.metadataSnapshot` is returned and can retain author metadata.

Open-access publication, DOI/Crossref registration, citation metadata, public issue/article browsing, full-text HTML, version-of-record control, corrections/retractions, and indexing policy pages are **MISSING** at the application layer. `Volume`, `Issue`, `PublishedArticle`, and several DOI strings are only data scaffolding.

Recommended Phase 2 scope is deliberately bounded: make submission files real and double-blind, centralize transitions and workflow events, implement screening and Handling Editor assignment, complete reviewer invitation/acceptance access controls, and finish structured report submission through `REVIEWS_COMPLETED`. Review rounds, decisions/revisions, production, proof approval, open publication, and DOI/Crossref belong to Phase 3 after the Phase 2 chain is proven end to end.

## 2. Repository Inventory

### Applications and packages

| Classification   | Path                                | Evidence and purpose                                                                             | State    |
| ---------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------ | -------- |
| Root workspace   | `package.json`, `package-lock.json` | npm workspaces `apps/*` and `packages/*`; ordered build, test, lint, typecheck, database scripts | EXISTING |
| API              | `apps/api`                          | NestJS 10 application, controllers/services, Prisma, JWT, BullMQ, S3 signing, Swagger            | EXISTING |
| Web              | `apps/web`                          | Next.js 15 App Router, React 19, workspace pages, auth provider, Playwright/Jest                 | EXISTING |
| Shared contracts | `packages/shared`                   | role keys, permissions, route selection, workflow labels/transitions, validation schemas         | EXISTING |
| Database         | `packages/database`                 | Prisma schema/client export, migrations, seed                                                    | EXISTING |
| Configuration    | `packages/config`                   | validated environment/configuration exports                                                      | EXISTING |
| UI               | `packages/ui`                       | reusable React `Button`, `Field`, and status UI exports                                          | EXISTING |

### Important folders and configuration

- **EXISTING:** API bootstrap and module composition: `apps/api/src/main.ts`, `apps/api/src/app.module.ts`, `apps/api/src/prisma`.
- **EXISTING:** API feature modules: `apps/api/src/modules/{auth,users,roles,journals,manuscripts,reviewers,reviewer-assignments,review-schedule,communications,decisions,reminders,dashboard,audit,operations}`.
- **EXISTING:** web routes and shared UI: `apps/web/app`, `apps/web/components`, `apps/web/lib`, `apps/web/middleware.ts`.
- **EXISTING:** API tests: `apps/api/src/**/*.spec.ts`, `apps/api/test/rbac.e2e-spec.ts`, `apps/api/test/security.spec.ts`.
- **EXISTING:** web tests: `apps/web/**/*.test.ts(x)`, `apps/web/e2e/role-workspaces.spec.ts`.
- **EXISTING:** shared tests: `packages/shared/src/permissions.spec.ts`, `packages/shared/src/workflow.spec.ts`.
- **EXISTING:** CI: `.github/workflows/ci.yml` runs PostgreSQL and Redis services, deploys/seeds Prisma, then format, lint, typecheck, test, build, and Docker builds.
- **EXISTING:** containers and local scripts: `docker-compose.yml`, `apps/api/Dockerfile`, `apps/web/Dockerfile`, `scripts/dev.mjs`, `scripts/setup-local-windows.ps1`, `scripts/verify.mjs`.
- **EXISTING:** environment/templates and tooling: `.env.example`, `eslint.config.mjs`, `.prettierrc`, `tsconfig.base.json`, `turbo.json`.

### Database files

- **EXISTING:** canonical schema: `packages/database/prisma/schema.prisma`.
- **EXISTING:** initial schema migration: `packages/database/prisma/migrations/20260720000000_init/migration.sql`.
- **EXISTING:** RBAC/session migration: `packages/database/prisma/migrations/20260725000000_secure_rbac_workspaces/migration.sql`.
- **EXISTING:** seed: `packages/database/prisma/seed.ts`.
- **EXISTING:** additional SQL constraints/search indexes: `packages/database/prisma/manual-constraints.sql` and the final SQL in the initial migration.

### Documentation inspected

The `docs` folder contains architecture, authentication, RBAC, manuscript, review, revision, dashboard, database, deployment, security, and test documents, including `docs/architecture.md`, `docs/DATABASE_SCHEMA.md`, `docs/RBAC_ARCHITECTURE.md`, `docs/MANUSCRIPT_SUBMISSION_WORKFLOW.md`, `docs/REVIEW_WORKFLOW.md`, `docs/REVISION_WORKFLOW.md`, `docs/API.md`, and prior audit reports. Source code and schema were treated as authoritative where documentation and implementation differ.

## 3. Current Technical Architecture

1. **EXISTING - monorepo:** root npm workspaces build `@jms/config`, `@jms/shared`, `@jms/database`, `@jms/ui`, `@jms/api`, and `@jms/web` in dependency order (`package.json`).
2. **EXISTING - backend:** `AppModule` in `apps/api/src/app.module.ts` imports `ConfigModule`, global throttling, BullMQ/Redis, `PrismaModule`, and the feature modules. `RbacGuard` is registered globally as `APP_GUARD`.
3. **EXISTING - persistence:** `PrismaService` in `apps/api/src/prisma/prisma.service.ts` provides PostgreSQL access using the generated client from `@jms/database`.
4. **EXISTING - authentication:** `AuthController`/`AuthService` issue short-lived bearer access tokens and HttpOnly refresh cookies backed by `UserSession`. Refresh rotates the stored session. Every protected API call re-reads the session, account, role assignments, and permissions.
5. **EXISTING - frontend:** `AuthProvider` in `apps/web/lib/auth.tsx` keeps the access token in memory and restores sessions from the refresh cookie. `AppShell` applies client permission/workspace checks and permission-filtered navigation from `apps/web/lib/workspaces.ts`.
6. **PARTIAL - authorization:** controller `@Permissions` decorators and service resource checks coexist, but permissions are any-of and are aggregated across all assigned roles. There is no centralized active-role policy or consistent journal/resource policy abstraction.
7. **PARTIAL - workflow:** `packages/shared/src/workflow.ts` centralizes adjacency only. Business actions still update statuses directly in `ManuscriptsService`, `ScreeningController`, `ReviewerAssignmentsService`, `DecisionsService`, and `ProductionController` without one transactional orchestrator.
8. **EXISTING - asynchronous delivery:** `CommunicationsService` persists `CommunicationLog` and `EmailQueue`, then schedules BullMQ jobs processed by `EmailProcessor`. `RemindersService` and `ReminderProcessor` schedule review reminders.
9. **PARTIAL - files:** `FilesController` signs S3 `GetObjectCommand` requests, but no upload/presigned-upload endpoint exists and Author submission stores only metadata paths.
10. **DISCONNECTED - publication:** Prisma includes `ProductionRecord`, `Volume`, `Issue`, and `PublishedArticle`; no publication module, public API, or public Next.js route consumes them.

## 4. Current Prisma Schema

Canonical evidence is `packages/database/prisma/schema.prisma`; migration evidence is in `packages/database/prisma/migrations`.

### Workflow enums

| Enum                                       | Current values/purpose                                                                                                                                                      | Support and gap                                                                                                                                  |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ReviewModel`                              | `SINGLE_BLIND`, `DOUBLE_BLIND`, `OPEN_REVIEW`; `Journal.reviewModel` defaults to `DOUBLE_BLIND`                                                                             | EXISTING configuration; PARTIAL enforcement is spread across response redaction and file visibility.                                             |
| `ManuscriptStatus`                         | 27 values listed in section 6                                                                                                                                               | EXISTING broad lifecycle; PARTIAL target mapping and no role/prerequisite-aware state machine.                                                   |
| `AssignmentStatus`                         | `DRAFT`, `INVITATION_PENDING`, `INVITATION_SENT`, `ACCEPTED`, `DECLINED`, `NO_RESPONSE`, `REVIEW_IN_PROGRESS`, `DUE_SOON`, `OVERDUE`, `SUBMITTED`, `COMPLETED`, `CANCELLED` | EXISTING invitation/review tracking; PARTIAL because service jumps from invitation to `REVIEW_IN_PROGRESS` and report completion to `COMPLETED`. |
| `InvitationResponse`                       | `ACCEPTED`, `DECLINED`, `NO_RESPONSE`, `WITHDRAWN`                                                                                                                          | EXISTING; decline reason remains in generic `notes`.                                                                                             |
| `DecisionType`                             | desk reject, reject, major/minor revision, accept, withdrawn, administrative closure                                                                                        | EXISTING; `RESUBMIT_FOR_REVIEW` is MISSING from reviewer recommendations, which are untyped strings.                                             |
| `CommunicationDirection`, `DeliveryStatus` | incoming/outgoing and `QUEUED`, `SENT`, `FAILED`, `SKIPPED`                                                                                                                 | EXISTING delivery persistence; retry scheduling has no explicit state.                                                                           |
| `FileVisibility`, `FileCategory`           | audience visibility plus manuscript/title page/supplement/revision/review/proof/publication categories                                                                      | EXISTING useful vocabulary; PARTIAL assignment and access lifecycle.                                                                             |
| `ProductionStatus`                         | `NOT_STARTED`, `COPYEDITING`, `PROOFS`, `CORRECTIONS_RECEIVED`, `READY`, `PUBLISHED`                                                                                        | EXISTING data vocabulary; MISSING author proof approval/correction-request states.                                                               |

### Identity, journal, and RBAC models

| Model                                  | Important fields, relationships, constraints/indexes                                                                                                                                 | Workflow support and gap                                                                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Journal`                              | ISSN/eISSN, publisher, languages, `reviewModel`, default deadlines, ID formats; relations to settings, manuscripts, article types, templates, reminders, volumes; unique `shortName` | EXISTING journal configuration. MISSING DOI prefix, license defaults, publication policies/frequency, preservation configuration.                |
| `JournalSetting`                       | JSON key/value; unique `(journalId,key)`                                                                                                                                             | PARTIAL flexible configuration without typed lifecycle/DOI policy.                                                                               |
| `User`                                 | identity, ORCID, institution, expertise, external researcher IDs, account status; roles/sessions/author/reviewer/assignments; unique/indexed email                                   | EXISTING account/profile base.                                                                                                                   |
| `UserSession`                          | refresh hash, `activeRoleKey`, user agent/IP, revocation/expiry; index `(userId,revokedAt)`                                                                                          | EXISTING active workspace persistence; PARTIAL because permissions are not reduced to that role.                                                 |
| `Role`, `Permission`, `RolePermission` | unique role key/name and permission key; composite RolePermission primary key                                                                                                        | EXISTING RBAC catalog.                                                                                                                           |
| `UserRole`                             | user/role, optional `journalId`, active/primary; unique `(userId,roleId,journalId)`; active indexes                                                                                  | EXISTING multi-role/journal assignment. `journalId` has no Prisma relation to `Journal`; active-role journal scope is aggregated from all roles. |
| `Author`                               | identity, email, ORCID, institution/country; optional unique user; unique email                                                                                                      | EXISTING author identity. PARTIAL affiliation representation: no normalized affiliation entity or multiple affiliations.                         |
| `Country`                              | unique ISO-2 code/name and active flag                                                                                                                                               | EXISTING reference data; PARTIAL because Author DTOs accept free-text country values rather than this catalog.                                   |
| `SystemSetting`                        | unique key with JSON value and timestamps                                                                                                                                            | EXISTING generic technical configuration; PARTIAL untyped settings and limited administration workflow.                                          |

### Manuscript and editorial models

| Model                                    | Important fields, relationships, constraints/indexes                                                                                                                                                                                                                              | Workflow support and gap                                                                                                                                                                                                                   |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ArticleType`, `Keyword`, `JelCode`      | journal article types and normalized keyword/JEL catalogs; unique journal/name, keyword value, and JEL code                                                                                                                                                                       | EXISTING metadata catalogs.                                                                                                                                                                                                                |
| `ManuscriptKeyword`, `ManuscriptJelCode` | composite primary keys joining manuscript to normalized metadata                                                                                                                                                                                                                  | EXISTING many-to-many persistence and duplicate prevention.                                                                                                                                                                                |
| `Manuscript`                             | journal/type, IDs, title/abstract/language, current version/status, handling/section editor scalar IDs, latest decision, DOI/volume/issue/pages/date, notes; relations to all workflow records; unique `(journalId,manuscriptId)`; indexes journal/status, title, submission date | EXISTING aggregate root. PARTIAL: ethics/funding/conflicts/declarations are serialized in `notes`; editor IDs are not relations; DOI/publication fields duplicate production/publication fields; no received/revised/accepted date fields. |
| `ManuscriptAuthor`                       | author order/role, affiliation, corresponding flag/contribution; unique manuscript-author and manuscript-order; corresponding index                                                                                                                                               | EXISTING ordered authorship. PARTIAL multiple affiliations and submission-specific ORCID/contact snapshots.                                                                                                                                |
| `ManuscriptVersion`                      | unique `versionId`, version number, title/abstract/status snapshots, `submittedAt`, lock, JSON metadata; relations to files, assignments, reports, decisions, communications, revisions/history; unique manuscript/version number                                                 | EXISTING version container and v1 lock. PARTIAL because `submittedAt` is required even for drafts and no service creates v2+ or ties versions to rounds.                                                                                   |
| `ManuscriptFile`                         | version, category, visibility, object metadata/checksum/path, active/deleted; index `(manuscriptId,versionId,category)`                                                                                                                                                           | EXISTING access vocabulary/storage pointer. PARTIAL: no upload state, sanitization/scan/approval state, immutable version-of-record marker, or public access policy.                                                                       |
| `EditorialBoardMember`                   | role, expertise/JEL, capacity/workload; index `(active,role)`                                                                                                                                                                                                                     | EXISTING data model. DISCONNECTED from assignment API and public editorial-board page.                                                                                                                                                     |
| `EditorAssignment`                       | manuscript/editor/role/assigner/start/end/active; manuscript and editor active indexes                                                                                                                                                                                            | EXISTING assignment record. DISCONNECTED: no create/replace/end controller/service; no uniqueness preventing multiple active assignments for the same role.                                                                                |
| `ManuscriptStatusHistory`                | previous/new status, actor, reason/internal note, version/decision scalar; manuscript/time index                                                                                                                                                                                  | EXISTING trace model. PARTIAL: not every status writer creates it, and decision relation is not declared.                                                                                                                                  |

### Review, decision, and communications models

| Model                                              | Important fields, relationships, constraints/indexes                                                                                                                                        | Workflow support and gap                                                                                                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Reviewer`, `ReviewerJelCode`                      | identity, ORCID/external IDs, expertise/JEL, workload/performance/conflict/blacklist; active indexes                                                                                        | EXISTING reviewer directory. PARTIAL automated conflicts and workload counters.                                                                                      |
| `ReviewerAssignment`                               | manuscript/version/reviewer, reviewer-name snapshot, Handling Editor scalar ID, deadlines/response/status/confidentiality; unique assignment ID; indexes version/status and reviewer/active | EXISTING assignment per version. MISSING `reviewRoundId`, assignment round number, and constraints against duplicate reviewer in a round.                            |
| `ReviewForm`, `ReviewFormQuestion`, `ReviewAnswer` | versioned forms and ordered questions/answers; relevant unique constraints                                                                                                                  | EXISTING structured review schema. DISCONNECTED from the current report DTO, which accepts arbitrary question IDs and does not bind a form.                          |
| `ReviewReport`                                     | assignment/version, string recommendation, separate confidential/editor and author comments, draft/submission/lock/reopen; assignment index                                                 | EXISTING draft/lock fields. PARTIAL: no round, typed recommendation, annotated-file relation, unique final report per assignment, or audit fields for submit/reopen. |
| `RevisionRequest`                                  | manuscript/version, type/dates/status and four file ID strings                                                                                                                              | EXISTING revision request scaffold. DISCONNECTED: file IDs are not relations and there is no submission service/UI.                                                  |
| `EditorialDecision`                                | manuscript/version/type/editor/date/letter, optional Handling Editor recommendation, included comments, immutable JSON snapshot; manuscript/date index                                      | EXISTING decision record. PARTIAL: no review round, no separate recommendation/approval workflow, and no uniqueness or supersession policy.                          |
| `CommunicationLog`                                 | recipient/type/status, manuscript/version and related assignment/decision/revision, SMTP ID; indexes manuscript/date and type/status                                                        | EXISTING trace. PARTIAL because some events bypass `CommunicationsService` and there is no payload/template snapshot.                                                |
| `EmailTemplate`, `EmailQueue`                      | versioned journal templates; idempotent queued messages, attempts/failure/sent; status/schedule index                                                                                       | EXISTING delivery support. PARTIAL retry state and idempotency key granularity.                                                                                      |
| `Notification`                                     | user/journal/category/body/entity/read timestamp; user/read and category/time indexes                                                                                                       | DISCONNECTED: no NestJS notification service/controller or frontend consumption.                                                                                     |
| `ReminderRule`, `ReminderExecution`                | journal/category offsets; execution keys and review assignment relation                                                                                                                     | EXISTING reviewer reminder scheduling. PARTIAL revision reminder relation is a scalar only; no audit/notification integration.                                       |
| `AuditLog`                                         | user/action/entity/old/new/IP/user agent/request ID/time; entity and time indexes                                                                                                           | EXISTING generic audit record. PARTIAL: no active role, manuscript, session, journal, metadata, correlation relation, or tamper-evidence.                            |

### Production and publication models

| Model              | Important fields, relationships, constraints/indexes                                                   | Workflow support and gap                                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ProductionRecord` | one-to-one manuscript; status, copyeditor, proof/correction dates, DOI, volume/issue scalar IDs, pages | PARTIAL persistence only. No relations for volume/issue, proof cycles, files, approval, license, or audit.                                                          |
| `Volume`, `Issue`  | journal/year/number and issue publication date; unique journal-volume-year and volume-issue            | EXISTING schema scaffolding. DISCONNECTED from APIs and public pages.                                                                                               |
| `PublishedArticle` | one-to-one manuscript, optional issue, DOI/title/pages/date/public URL; DOI index                      | DISCONNECTED minimal publication pointer. DOI is indexed but not unique; no article body, final PDF, metadata snapshot, version, license, references, or lifecycle. |

## 5. Current Roles and Permissions

### Actual roles and default routes

`ROLE_KEYS` and `ROLE_DEFINITIONS` in `packages/shared/src/permissions.ts` define all eight required roles:

| Role                   | Current route                | Seed evidence                      | State    |
| ---------------------- | ---------------------------- | ---------------------------------- | -------- |
| `SYSTEM_ADMINISTRATOR` | `/admin/dashboard`           | `packages/database/prisma/seed.ts` | EXISTING |
| `EDITOR_IN_CHIEF`      | `/editor/dashboard`          | same                               | EXISTING |
| `MANAGING_EDITOR`      | `/editor/dashboard`          | same                               | EXISTING |
| `HANDLING_EDITOR`      | `/handling-editor/dashboard` | same                               | EXISTING |
| `REVIEWER`             | `/reviewer/dashboard`        | same                               | EXISTING |
| `AUTHOR`               | `/author/dashboard`          | same                               | EXISTING |
| `PRODUCTION_EDITOR`    | `/production/dashboard`      | same                               | EXISTING |
| `READ_ONLY_AUDITOR`    | `/audit/dashboard`           | same                               | EXISTING |

The seed upserts role definitions, permission keys, `ROLE_PERMISSION_MATRIX`, one demo user for each role, a multi-role Author/Reviewer, a journal, article types, JEL codes, templates, reminder rules, and a sample under-review manuscript.

### Permission mapping findings

- **EXISTING:** granular constants cover dashboards, users, roles, journals, manuscripts, authors, reviewers, reviews, decisions, revisions, communications, production, publication, reports, audit, and settings (`PERMISSIONS`).
- **EXISTING:** `READ_ONLY_AUDITOR` is mapped only to read permissions; unit and API tests verify baseline mutation denial.
- **PARTIAL:** `SYSTEM_ADMINISTRATOR` receives every permission through `Object.values(PERMISSIONS)`, including editorial decision, reviewer, revision, production, and publication actions. This violates the requirement that administrators do not automatically participate editorially.
- **PARTIAL:** `MANAGING_EDITOR` explicitly loses `decisionsApprove` and `decisionsSend`, although the target responsibility requires Managing Editors to issue decisions.
- **PARTIAL:** `HANDLING_EDITOR` receives `decisionsRecommend`, but no endpoint consumes it as a recommendation action.
- **PARTIAL:** aliases such as `usersManage: "users.view"`, `rolesManage: "roles.view"`, and `reviewsRead: "reviews.view_assigned"` make names imply broader capability than their values.

### Enforcement points

- **EXISTING:** `@Permissions` in `apps/api/src/common/permissions.decorator.ts` sets controller metadata.
- **EXISTING:** `RbacGuard.canActivate` in `apps/api/src/common/rbac.guard.ts` verifies access JWTs, session identity, expiry/revocation, active account, active roles, and any-of required permissions on every protected request.
- **EXISTING:** `@CurrentUser` in `apps/api/src/common/current-user.decorator.ts` exposes the authenticated principal.
- **EXISTING:** service/controller resource checks exist in `ManuscriptsService`, `ReviewerAssignmentsService`, `ReviewScheduleService`, `DecisionsService`, `FilesController`, `ScreeningController`, `CommunicationsController`, `ProductionController`, and `DashboardService`.
- **PARTIAL:** `RbacGuard` computes `permissions` and `journalIds` from all active `UserRole` rows, not the selected `activeRoleKey`. The tests explicitly codify this union in `apps/api/src/common/rbac.guard.spec.ts` (`calculates effective permissions from every active assigned role`).
- **PARTIAL:** controller permissions are any-of (`required.some`), which is useful for shared read routes but cannot express all-of, role, state, assignment, and active-workspace conditions.
- **PROPOSED:** derive effective permissions and journal scope from the active role assignment only; use policy/resource guards for role + manuscript + state checks; keep frontend checks as usability controls only.

## 6. Current Manuscript Statuses

The exact Prisma enum in `packages/database/prisma/schema.prisma` is:

`DRAFT`, `SUBMITTED`, `ADMINISTRATIVE_CHECK`, `RETURNED_FOR_TECHNICAL_CORRECTIONS`, `AWAITING_EDITOR_ASSIGNMENT`, `EDITOR_ASSIGNED`, `UNDER_INITIAL_EDITORIAL_REVIEW`, `DESK_REJECTED`, `REVIEWER_SELECTION`, `REVIEWERS_INVITED`, `UNDER_REVIEW`, `REVIEWS_PARTIALLY_RECEIVED`, `REVIEWS_COMPLETED`, `AWAITING_EDITORIAL_DECISION`, `MAJOR_REVISION_REQUESTED`, `MINOR_REVISION_REQUESTED`, `REVISION_SUBMITTED`, `REVISION_UNDER_REVIEW`, `ACCEPTED`, `REJECTED`, `WITHDRAWN`, `IN_COPYEDITING`, `PROOFS_SENT`, `PROOF_CORRECTIONS_RECEIVED`, `READY_FOR_PUBLICATION`, `PUBLISHED`, `ARCHIVED`.

`packages/shared/src/workflow.ts` duplicates these as display strings and defines adjacency in `MANUSCRIPT_TRANSITIONS`. `ManuscriptsService.changeStatus` converts between enum values and labels.

### Target comparison

| Target status                            | Current mapping                                                 | Assessment                                                       |
| ---------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------- |
| `DRAFT`                                  | `DRAFT`                                                         | EXISTING                                                         |
| `SUBMITTED`                              | `SUBMITTED`                                                     | EXISTING                                                         |
| `INITIAL_SCREENING`                      | `ADMINISTRATIVE_CHECK` and/or `UNDER_INITIAL_EDITORIAL_REVIEW`  | REQUIRES MAPPING; two ambiguous current states                   |
| `RETURNED_FOR_CORRECTION`                | `RETURNED_FOR_TECHNICAL_CORRECTIONS`                            | REQUIRES MAPPING                                                 |
| `DESK_REJECTED`                          | `DESK_REJECTED`                                                 | EXISTING                                                         |
| `AWAITING_HANDLING_EDITOR`               | `AWAITING_EDITOR_ASSIGNMENT`                                    | REQUIRES MAPPING                                                 |
| `HANDLING_EDITOR_ASSIGNED`               | `EDITOR_ASSIGNED`                                               | REQUIRES MAPPING; current name does not identify assignment role |
| `REVIEWER_SELECTION`                     | `REVIEWER_SELECTION`                                            | EXISTING                                                         |
| `REVIEWERS_INVITED`                      | `REVIEWERS_INVITED`                                             | EXISTING                                                         |
| `UNDER_REVIEW`                           | `UNDER_REVIEW`                                                  | EXISTING                                                         |
| `REVIEWS_COMPLETED`                      | `REVIEWS_COMPLETED`                                             | EXISTING                                                         |
| `HANDLING_EDITOR_RECOMMENDATION_PENDING` | no enum value                                                   | MISSING                                                          |
| `EDITORIAL_DECISION_PENDING`             | `AWAITING_EDITORIAL_DECISION`                                   | REQUIRES MAPPING                                                 |
| `MINOR_REVISION`                         | `MINOR_REVISION_REQUESTED`                                      | REQUIRES MAPPING                                                 |
| `MAJOR_REVISION`                         | `MAJOR_REVISION_REQUESTED`                                      | REQUIRES MAPPING                                                 |
| `REVISION_SUBMITTED`                     | `REVISION_SUBMITTED`                                            | EXISTING enum; PARTIAL workflow                                  |
| `RE_REVIEW`                              | `REVISION_UNDER_REVIEW`                                         | REQUIRES MAPPING                                                 |
| `ACCEPTED`                               | `ACCEPTED`                                                      | EXISTING                                                         |
| `REJECTED`                               | `REJECTED`                                                      | EXISTING                                                         |
| `IN_PRODUCTION`                          | `IN_COPYEDITING`                                                | PARTIAL; target is broader                                       |
| `PROOF_SENT_TO_AUTHOR`                   | `PROOFS_SENT`                                                   | REQUIRES MAPPING                                                 |
| `PROOF_CORRECTIONS_REQUESTED`            | no equivalent; `PROOF_CORRECTIONS_RECEIVED` means a later event | MISSING                                                          |
| `PROOF_APPROVED`                         | no enum value                                                   | MISSING                                                          |
| `READY_FOR_PUBLICATION`                  | `READY_FOR_PUBLICATION`                                         | EXISTING                                                         |
| `PUBLISHED`                              | `PUBLISHED`                                                     | EXISTING                                                         |
| `WITHDRAWN`                              | `WITHDRAWN`                                                     | EXISTING                                                         |

Current values with no one-to-one target state:

| Current status                   | Target treatment                                                                             | Assessment                                  |
| -------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `ADMINISTRATIVE_CHECK`           | map to `INITIAL_SCREENING` after deciding whether to retire `UNDER_INITIAL_EDITORIAL_REVIEW` | REQUIRES MAPPING                            |
| `UNDER_INITIAL_EDITORIAL_REVIEW` | map to `INITIAL_SCREENING` or a documented pre-review editorial substate                     | REQUIRES MAPPING / ambiguous                |
| `REVIEWS_PARTIALLY_RECEIVED`     | keep as round-derived progress, not necessarily a manuscript state                           | PARTIAL / target has no explicit equivalent |
| `ARCHIVED`                       | represent retention/closure separately from the terminal semantic status                     | PARTIAL / target has no explicit equivalent |

### Transition safety

- **EXISTING:** adjacency rejects unknown direct transitions in `canTransition`.
- **PARTIAL:** `StatusChangeDto.newStatus` is a free string; mapping throws/accepts based on string normalization rather than a DTO enum.
- **PARTIAL:** adjacency has no action, permitted role, required fields/files/records, or side effects.
- **PARTIAL:** `ManuscriptsController.changeStatus` permits any caller with one of `manuscripts.screen`, `decisions.create`, or `production.manage`; `changeStatus` does not bind each edge to the appropriate permission.
- **UNSAFE:** screening, reviewer invitation, decision, and production code can update status outside `changeStatus`, so adjacency and status history are not universal.
- **UNSAFE:** current edges allow `Accepted -> Ready for Publication` without production/proof requirements and `Published -> Archived` without a correction/retraction/version policy.
- **PROPOSED:** preserve existing enum values initially and map them to action semantics in one transactional transition service; add only evidence-backed states through a future migration.

## 7. Current Backend Modules

All routes below are under the global `/api` prefix from `apps/api/src/main.ts`.

| Area/module                                                                    | Controllers, endpoints, methods, dependencies                                                                                                   | Authorization/integration                                                                                                                       | Gaps                                                                                                                                                                                      |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth: `apps/api/src/modules/auth`                                              | `AuthController`; register, login, refresh, logout, `me`, workspace switch, logout-all, forgot/reset password; `AuthService` + Prisma/JWT/Audit | Public auth routes; protected session/workspace routes; switch validates assigned active role; refresh/account checks                           | PARTIAL permission union; forgot-password only logs and sends no token/email; reset uses access JWT secret; no admin session UI                                                           |
| Users: `apps/api/src/modules/users`                                            | `GET /users`; `UsersService.list`                                                                                                               | `users.view`; selected safe fields                                                                                                              | PARTIAL read-only: no create/update/deactivate/role-assignment endpoints despite permissions                                                                                              |
| Roles: `apps/api/src/modules/roles`                                            | `GET /roles`; `RolesService.list`                                                                                                               | `roles.view`                                                                                                                                    | PARTIAL read-only: no role/permission mutation                                                                                                                                            |
| Journals: `apps/api/src/modules/journals`                                      | `GET /journals`, `GET /journals/:id/settings`; direct Prisma                                                                                    | any-of journal view/manage/settings; settings requires manage                                                                                   | PARTIAL no journal CRUD, policy, DOI, publication-frequency APIs                                                                                                                          |
| Manuscripts: `apps/api/src/modules/manuscripts`                                | create/list/get/update draft, final submit, status patch; `ManuscriptsService`                                                                  | permissions plus ownership/assignment/journal/production scope; Audit and Communications modules imported                                       | PARTIAL file metadata only; no revision/withdraw endpoint; duplicate legacy `submit` service method is DISCONNECTED; generic status patch is overbroad                                    |
| Files: `apps/api/src/modules/operations/files.controller.ts`                   | list manuscript files; get five-minute S3 signed URL                                                                                            | manuscript resource check + active-role visibility list                                                                                         | PARTIAL no upload endpoint; reviewer acceptance not required; no scan/sanitize/anonymous approval; production users cannot see author files for copyediting                               |
| Screening: `apps/api/src/modules/operations/screening.controller.ts`           | get screening pseudo-history; save checklist/decision                                                                                           | `manuscripts.screen` and journal scope                                                                                                          | PARTIAL stores checklist inside `AuditLog`, directly updates status, omits `ManuscriptStatusHistory`, communications, notification, formal screening model, and transition validation     |
| Editorial assignments                                                          | `EditorAssignment` model only; no module/controller/service                                                                                     | no callable assignment operation                                                                                                                | DISCONNECTED; seed creates sample assignment but editors cannot assign/replace/end a Handling Editor                                                                                      |
| Reviewers: `apps/api/src/modules/reviewers`                                    | `GET /reviewers`; query name/email/institution/expertise/keywords/country; workload ordering                                                    | reviewer manage/invite                                                                                                                          | PARTIAL returns full profiles; `jelCode` DTO field is unused; no manuscript-specific conflict matching or CRUD                                                                            |
| Reviewer assignments: `apps/api/src/modules/reviewer-assignments`              | list, invite, respond; `ReviewerAssignmentsService` + Audit + Communications                                                                    | invitation checks journal/assignment scope, self-authorship conflict, duplicate active version assignment; respond restricted to reviewer owner | PARTIAL no round, minimum reviewer count, replacement/cancel endpoint, formal conflict model, status history, notification, or accepted-access grant                                      |
| Review schedule: `apps/api/src/modules/review-schedule`                        | `GET /review-schedule`; `ReviewScheduleService.list` and calculated schedule status                                                             | journal and Handling Editor scope                                                                                                               | EXISTING operational read view; PARTIAL no invitation/replacement actions in UI                                                                                                           |
| Review reports: `apps/api/src/modules/operations/review-reports.controller.ts` | save draft/final; reopen                                                                                                                        | assignment owner/status check; editors with `reviews.reopen` scoped by journal                                                                  | PARTIAL free-string recommendation, no form binding/required-question validation, no attachment API, no audit/communication/notification/status aggregation, no round                     |
| Decisions: `apps/api/src/modules/decisions`                                    | list/create; `DecisionsService` + Audit + Communications                                                                                        | decision approval and journal/assignment checks                                                                                                 | PARTIAL no separate recommendation; allowed source statuses only; direct status update; no active-role isolation; author comments redaction bug; revision `versionNumber` hard-coded to 1 |
| Communications: `apps/api/src/modules/communications`                          | list/by manuscript/manual send; `CommunicationsService`, `EmailProcessor`                                                                       | resource-scoped reads and sends; BullMQ retry with DB statuses                                                                                  | PARTIAL no inbound messages/templates rendering/notifications/audit; repeated event idempotency key omits event/round/attempt identity                                                    |
| Notifications                                                                  | Prisma `Notification` only                                                                                                                      | none                                                                                                                                            | DISCONNECTED: no module, service, endpoints, unread count, or frontend                                                                                                                    |
| Reminders: `apps/api/src/modules/reminders`                                    | admin-triggered run-due; service/processor                                                                                                      | settings manage; reviewer deadlines                                                                                                             | PARTIAL only review reminders, no audit/in-app notification/revision/proof reminders or scheduler bootstrap evidence                                                                      |
| Dashboard: `apps/api/src/modules/dashboard`                                    | `/dashboard/{me,admin,editorial,handling-editor,reviewer,author,production,audit}`; `DashboardService`                                          | dedicated dashboard permissions and resource filters                                                                                            | EXISTING real Prisma metrics/records; not mock data                                                                                                                                       |
| Production: `apps/api/src/modules/operations/production.controller.ts`         | list and upsert production record                                                                                                               | production manage, journal + accepted/production-stage scope                                                                                    | PARTIAL no manuscript transition, proof file/author response, volume/issue relations, publication record, notification, communication, or audit                                           |
| Publication                                                                    | Prisma models only                                                                                                                              | no route                                                                                                                                        | MISSING Nest module/controller/service and unauthenticated read API                                                                                                                       |
| Audit: `apps/api/src/modules/audit`                                            | `GET /audit-logs`; `AuditService.log`                                                                                                           | `audit.view`                                                                                                                                    | PARTIAL global unfiltered listing; incomplete context fields; many workflow paths write directly or omit audit                                                                            |

No circular module dependency was observed in this audit. `AuditModule`, `CommunicationsModule`, and global `PrismaModule` are reused by their current consumers.

## 8. Current Frontend Routes and Workspaces

| Route                                                   | Exact page file                                   | Intended role/access and API                                         | Completeness                                                                          |
| ------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `/`                                                     | `apps/web/app/page.tsx`                           | refresh-cookie middleware then client redirects to `user.redirectTo` | EXISTING workspace entry; not a public journal home                                   |
| `/login`                                                | `apps/web/app/login/page.tsx`                     | public; `POST /auth/login`                                           | EXISTING login; PARTIAL unsafe role-incompatible local redirect                       |
| `/register`                                             | `apps/web/app/register/page.tsx`                  | public; `POST /auth/register`                                        | EXISTING Author registration                                                          |
| `/forgot-password`, `/reset-password`, `/verify-email`  | matching `apps/web/app/*/page.tsx`                | public UI                                                            | PARTIAL/static; not integrated into complete delivery/verification flows              |
| `/access-denied`, `/access-pending`, `/session-expired` | matching page files                               | public outcome pages                                                 | EXISTING basic states                                                                 |
| `/admin/dashboard`                                      | `apps/web/app/admin/dashboard/page.tsx`           | System Administrator; AppShell + `/dashboard/admin`                  | EXISTING live dashboard                                                               |
| `/admin/users`                                          | `apps/web/app/admin/users/page.tsx`               | System Administrator; `GET /users`                                   | PARTIAL list only                                                                     |
| `/admin/roles`                                          | `apps/web/app/admin/roles/page.tsx`               | System Administrator; `GET /roles`                                   | PARTIAL list only                                                                     |
| `/admin/settings`                                       | `apps/web/app/admin/settings/page.tsx`            | System Administrator; settings permission                            | PARTIAL mostly static controls; no complete save workflow                             |
| `/admin/audit-log`                                      | `apps/web/app/admin/audit-log/page.tsx`           | Administrator/Auditor metadata; audit permission                     | PARTIAL static table markup with no API fetch                                         |
| `/editor/dashboard`                                     | `apps/web/app/editor/dashboard/page.tsx`          | EIC/Managing Editor; `/dashboard/editorial`                          | EXISTING live dashboard, no workflow action screens                                   |
| `/editor/review-schedule`                               | `apps/web/app/editor/review-schedule/page.tsx`    | editorial/Handling Editor; intended `/review-schedule`               | PARTIAL static rows/buttons; no fetch evidence in page                                |
| `/editor/communications`                                | `apps/web/app/editor/communications/page.tsx`     | editorial/Handling Editor                                            | PARTIAL static rows/button; no API integration                                        |
| `/handling-editor/dashboard`                            | `apps/web/app/handling-editor/dashboard/page.tsx` | Handling Editor; `/dashboard/handling-editor`                        | EXISTING live scoped dashboard only                                                   |
| `/reviewer/dashboard`                                   | `apps/web/app/reviewer/dashboard/page.tsx`        | Reviewer; `/dashboard/reviewer`                                      | EXISTING live dashboard only; no invitation/report/file pages                         |
| `/author/dashboard`                                     | `apps/web/app/author/dashboard/page.tsx`          | Author; `/dashboard/author`                                          | EXISTING live dashboard                                                               |
| `/manuscripts`                                          | `apps/web/app/manuscripts/page.tsx`               | shared permitted roles; `GET /manuscripts`                           | EXISTING live list/search; no detail route                                            |
| `/manuscripts/new`                                      | `apps/web/app/manuscripts/new/page.tsx`           | Author; draft/update/submit endpoints                                | PARTIAL submission wizard; metadata-only files and missing strict double-blind fields |
| `/production/dashboard`                                 | `apps/web/app/production/dashboard/page.tsx`      | Production Editor; `/dashboard/production`                           | EXISTING live dashboard only                                                          |
| `/audit/dashboard`                                      | `apps/web/app/audit/dashboard/page.tsx`           | Auditor; `/dashboard/audit`                                          | EXISTING live dashboard only                                                          |
| `/editorial-board/dashboard`                            | `apps/web/app/editorial-board/dashboard/page.tsx` | no role in required role catalog/route metadata                      | DISCONNECTED legacy route                                                             |
| `/section-editor/dashboard`                             | `apps/web/app/section-editor/dashboard/page.tsx`  | no role in required role catalog/route metadata                      | DISCONNECTED legacy route                                                             |
| Public journal/volume/issue/article/search              | no page files under `apps/web/app`                | unauthenticated target                                               | MISSING                                                                               |

`apps/web/middleware.ts` protects every route except a small public set by checking only presence of `jms_refresh`. It cannot verify session validity, role, permission, or route scope. `useProtectedRoute` and `AppShell` perform client redirects, while the backend remains the authoritative control.

## 9. Login, Session, Active Role, and Redirect Audit

### Current flow

1. **EXISTING:** `AuthService.login` verifies the account/password and calls `issueTokens`.
2. **EXISTING:** `issueTokens` chooses requested/primary/first active role, creates `UserSession.activeRoleKey`, returns an access token and `getDefaultWorkspaceRoute` result, and `AuthController` writes the HttpOnly refresh cookie.
3. **EXISTING:** `AuthProvider` stores the access token in React memory; on browser load it posts to `/auth/refresh`, rotates the refresh session, and restores user/role state.
4. **EXISTING:** `AuthService.switchWorkspace` rejects unknown/unassigned/inactive roles, updates the current session, audits the change, and returns the target route.
5. **EXISTING:** role removal and account deactivation are checked on every request by `RbacGuard`; tests cover immediate denial and fallback from a removed active role.
6. **PARTIAL:** access tokens are cleared on 401. On 403, the client refreshes `/auth/me`, but permission changes are reflected only after a request returns 403 or a refresh.

### Exact Author access-denied cause

The default Author redirect is correct: `ROLE_DEFINITIONS.AUTHOR.workspaceRoute` is `/author/dashboard`, and both API and Playwright tests assert it. The unauthorized redirect occurs when an unauthenticated Author first requests another protected local path, for example `/admin/dashboard`:

1. `apps/web/middleware.ts` sees no refresh cookie and builds `/login?redirect=/admin/dashboard`.
2. After successful login, `LoginForm.onSubmit` in `apps/web/app/login/page.tsx` gives any syntactically local `redirect` query priority over `session.redirectTo`.
3. It validates only that the value starts with one `/`, is not `//`, and is not `/`; it does not validate the path against `session.user.activeRoleKey`, `WORKSPACE_ROUTES`, or permissions.
4. The Author is sent to `/admin/dashboard` and then `AppShell` detects the workspace/permission mismatch and redirects to `/access-denied`.

Thus this is a **PARTIAL** frontend redirect-validation defect, not a wrong Author role definition. **PROPOSED:** accept a post-login return URL only when `findRouteMetadata` permits the active role and returned permissions; otherwise use the server-provided `session.redirectTo`.

### Active-role authorization risk

`AuthService.serializeUser` and `RbacGuard.canActivate` both union permissions and journal IDs from every active assignment. `activeRoleKey` affects redirect, menu, and some special-case redaction only. A multi-role Author/Reviewer in Reviewer workspace can still carry Author mutation permissions at the guard layer; similar editorial/administrative combinations have larger impact. **PROPOSED:** resolve one active `UserRole` assignment per request, derive permissions and journal scope from it, include active role in policy/audit context, and require an explicit role switch for cross-workspace operations.

## 10. Current Workflow Trace

| Connection            | Current code path and database operation                                                                                                                  | Permission/events                                                 | Missing link                                                                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Author draft          | `POST /manuscripts` -> `ManuscriptsService.createDraft`; creates `Manuscript`, v1 `ManuscriptVersion`, author link/history/audit                          | `manuscripts.create`; ownership asserted                          | PARTIAL draft version has non-null submitted timestamp; no actual file upload                                                                       |
| Draft update          | `PATCH /manuscripts/:id` -> `updateDraft`; updates metadata/authors/keyword/JEL/file metadata and version snapshot                                        | `manuscripts.update_draft`; owner + DRAFT/correction state; audit | PARTIAL declarations in JSON notes; files all `EDITOR_ONLY`; no upload/checksum verification                                                        |
| Submit                | `POST /manuscripts/:id/submit` -> `submitFinal`; validates baseline, locks v1, sets `SUBMITTED`, creates status history/audit/communication row           | `manuscripts.submit`; owner                                       | PARTIAL does not require anonymous manuscript + title page; communication bypasses queue service; no notification/editor receipt event              |
| Screening             | `POST /editorial-screening` -> `ScreeningController.save`; direct manuscript update and `AuditLog` row                                                    | `manuscripts.screen`; journal scope                               | PARTIAL no formal record/history/notification/email/central transition; "Pass" and assign both map to awaiting assignment                           |
| Handling Editor       | `EditorAssignment` exists; only seed creates sample row                                                                                                   | permission constant `manuscripts.assign_editor` exists            | DISCONNECTED no endpoint/service/UI, replacement, workload validation, or event chain                                                               |
| Reviewer selection    | `GET /reviewers` -> `ReviewersController.search`                                                                                                          | reviewer update/assign permission                                 | PARTIAL JEL parameter unused, conflict checks deferred to invite, no manuscript-aware recommendations                                               |
| Reviewer invite       | `POST /reviewer-assignments/invite` -> `ReviewerAssignmentsService.invite`; creates assignment, sets manuscript `REVIEWERS_INVITED`, queues email, audits | `reviewers.assign`; journal + assigned editor unless read-all     | PARTIAL no round/minimum count/history/notification; direct status update; broad read-all roles can invite                                          |
| Accept/decline        | `PATCH /reviewer-assignments/:id/respond`; updates response/confidentiality/status, audits                                                                | `reviews.submit`; reviewer ownership                              | PARTIAL no editor notification/email/status aggregation; accepted state stored as `REVIEW_IN_PROGRESS`, not `ACCEPTED`                              |
| Review report         | `POST /review-reports`; creates/updates report/answers; final locks report and completes assignment                                                       | `reviews.submit`; assignment owner and allowed assignment state   | PARTIAL no review-form validation, typed recommendation, anonymous attachment, audit/communications/notification, manuscript completion calculation |
| HE recommendation     | optional string accepted only inside `CreateDecisionDto` and saved on `EditorialDecision`                                                                 | `decisions.recommend` exists but no route uses it                 | MISSING independent recommendation record/action/state/editor notification                                                                          |
| Editorial decision    | `POST /decisions` -> `DecisionsService.create`; creates decision, updates manuscript/history, optional `RevisionRequest`, queues author email, audits     | `decisions.approve`; journal/assignment checks                    | PARTIAL Managing Editor denied by matrix; admin editorial power; no round; author redaction hides included comments by default                      |
| Author revision       | `RevisionRequest` and revision file categories exist                                                                                                      | `revisions.submit` permission exists                              | DISCONNECTED no controller/service/page, no v2 creation, response letter upload, status/history/events                                              |
| Additional round      | current enum has `REVISION_UNDER_REVIEW`; assignments link versions                                                                                       | no action path                                                    | MISSING round entity, round sequencing, reviewer reuse/new selection, second-round reports/recommendations/decisions                                |
| Acceptance/production | decision can set `ACCEPTED`; `PUT /production/manuscript/:id` upserts `ProductionRecord`                                                                  | decision and production permissions                               | PARTIAL production record does not change manuscript state, create history/audit/events, or manage files                                            |
| Proof                 | file category `PROOF`, status `PROOFS_SENT`, date fields exist                                                                                            | generic production update/status patch                            | DISCONNECTED no proof upload/send/author approve/correct action                                                                                     |
| Publication           | `Volume`, `Issue`, `PublishedArticle`, DOI strings exist                                                                                                  | `publication.manage` constant                                     | MISSING service/API/UI, public access, HTML/PDF version-of-record, DOI/Crossref/indexing pipeline                                                   |

The path is therefore connected through initial submission only at a basic data level. It breaks operationally at Handling Editor assignment, resumes as isolated invitation/report/decision endpoints, and breaks again at revision, proof, and publication.

## 11. Double-Blind Review Audit

### Current controls

- **EXISTING:** `Journal.reviewModel` defaults to `DOUBLE_BLIND`.
- **EXISTING:** `FileCategory` distinguishes `ANONYMOUS_MANUSCRIPT`, `TITLE_PAGE`, author/revision files, reviewer attachments, proofs, and published articles; `FileVisibility` distinguishes author, reviewer, editor, production, and public audiences.
- **EXISTING:** `FilesController.list` and `signedUrl` call `assertManuscriptAccess` and filter allowed visibility. While `activeRoleKey === REVIEWER`, only `REVIEWER_VISIBLE` and `PUBLIC` are returned, even if another assigned role grants broader permissions. `apps/api/src/modules/operations/files.controller.spec.ts` covers this behavior.
- **EXISTING:** `ManuscriptsService.findOne` invokes `redactManuscriptForBlindReviewer` for an assigned reviewer in a double-blind journal. It removes author relations, creator/updater IDs, communications, decisions, status history, internal notes, and reviewer assignments. Unit and API tests cover the primary redaction.
- **EXISTING:** `redactManuscriptForAuthor` removes reviewer assignments and internal notes and limits communications to recipient type `Authors`.
- **EXISTING:** review comments have separate `ReviewReport.commentsToAuthors` and `ReviewReport.confidentialCommentsToEditor` fields.
- **EXISTING:** reviewer invitation rejects a Reviewer whose linked user ID or email matches a manuscript author.

### Upload and download reality

- **MISSING:** no API endpoint accepts bytes, initiates a multipart/presigned upload, finalizes an object, or verifies that an S3 object exists. The only current Author action is `SubmissionWizard` sending filename/MIME/size metadata in JSON to `ManuscriptsService.linkFileMetadata`.
- **PARTIAL:** `linkFileMetadata` sanitizes a filename, allows four MIME strings, computes/falls back to a metadata checksum, and writes a synthetic `local-metadata/...` path. It does not inspect file contents.
- **PARTIAL:** every file supplied by `SubmissionWizard` is categorized `ORIGINAL_MANUSCRIPT`; every metadata record is assigned `EDITOR_ONLY`. Consequently, the Author cannot retrieve the recorded file through `FilesController`, and an accepted Reviewer has no reviewer-visible manuscript file.
- **MISSING:** required separate controls for title page, anonymized manuscript, anonymous supplement, cover letter, and private declarations are not represented in the current wizard.
- **PARTIAL:** signed URLs expire after 300 seconds and sanitize `Content-Disposition`, but access is based on any active reviewer assignment, not acceptance/confidentiality status.

### Precise identity-exposure and integrity risks

1. **PARTIAL - pre-acceptance access:** `FilesController.assertManuscriptAccess` accepts any active `ReviewerAssignment`, including `INVITATION_SENT` or `DECLINED`; a reviewer-visible object could be downloaded before acceptance/confidentiality agreement or after decline unless the assignment is deactivated.
2. **PARTIAL - snapshot leakage:** `findOne` includes every `ManuscriptVersion`; `redactManuscriptForBlindReviewer` does not sanitize `metadataSnapshot`. `updateDraft` can place submission metadata in that JSON, and the legacy `submit` path snapshots author DTOs. Author names/emails may therefore survive top-level redaction.
3. **MISSING - document metadata sanitation:** no code inspects PDF/DOC/DOCX authors, comments, tracked changes, custom properties, paths, embedded media metadata, or document text for identity.
4. **PARTIAL - filenames:** reviewer-visible records expose `originalFilename`; names such as `Smith_revised.docx` can reveal identity even when file visibility is correct.
5. **MISSING - anonymous approval:** no editor approval records that a specific file is safe for a specific review round.
6. **MISSING - supplement policy:** `SUPPLEMENTARY_MATERIAL` has no anonymous/non-anonymous distinction beyond manually assigned visibility, and the UI cannot make that choice.
7. **PARTIAL - Reviewer report access:** report creation is assignment-owner scoped, but there is no dedicated read DTO that proves confidential comments are excluded from all Author-facing paths.
8. **PARTIAL - Author decision comments:** `redactManuscriptForAuthor` sets `includedReviewerComments` to `null` whenever `excludedConfidentialComments` is true. `EditorialDecision.excludedConfidentialComments` defaults true and `DecisionsService.create` does not change it, so intended comments may be hidden rather than safely delivered.
9. **PARTIAL - role union:** multi-role permission union can grant actions from another role while the Reviewer workspace is active. The special reviewer redaction protects `findOne` and `FilesController`, but it is not a system-wide active-role guarantee.
10. **MISSING - storage defense:** no repository evidence of malware scanning, quarantine, content-type sniffing, object immutability, encryption/key policy, or signed upload limits.

**PROPOSED architecture:** introduce a file lifecycle (`PENDING_UPLOAD -> UPLOADED -> SCANNING -> QUARANTINED|SAFE -> ANONYMITY_REVIEW -> APPROVED`), version/round-scoped file access policy, separate original and sanitized display filenames, and one backend `FileAccessPolicy` used by metadata, upload, download, and publication endpoints. Reviewer grants must require an accepted active assignment for the current round and an explicitly reviewer-approved file.

## 12. Versioning and Review-Round Audit

| Capability                    | Evidence                                                                                                 | Assessment                                                                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Manuscript versions           | `ManuscriptVersion`, unique `(manuscriptId,versionNumber)`, unique `versionId`; current version relation | EXISTING schema                                                                                                                                  |
| Immutable submitted version   | `submitFinal` sets v1 `lockedAt` and draft updates require editable manuscript state                     | PARTIAL: services do not consistently reject all writes to files/related metadata after lock; draft `submittedAt` is populated before submission |
| Preserve previous versions    | relational design supports many versions                                                                 | PARTIAL: no API creates v2+, so preservation is not exercised                                                                                    |
| Review rounds                 | no `ReviewRound` model/enum/round number                                                                 | MISSING                                                                                                                                          |
| Assignments per round         | `ReviewerAssignment.versionId`                                                                           | PARTIAL proxy by version, but one version can require multiple rounds and no round lifecycle exists                                              |
| Reports per version           | `ReviewReport.versionId` and assignment relation                                                         | EXISTING relation; no round or unique final-report constraint                                                                                    |
| Decisions per version/round   | `EditorialDecision.versionId`                                                                            | PARTIAL version only; no round, sequence, supersession, or finalization constraint                                                               |
| Response-to-reviewers files   | `AUTHOR_RESPONSE_LETTER` category and scalar ID on `RevisionRequest`                                     | DISCONNECTED; no upload/relation/API/UI                                                                                                          |
| Second/later rounds           | `REVISION_UNDER_REVIEW` status and reusable assignment service                                           | MISSING orchestration, version creation, round sequence, state reset, and tests                                                                  |
| Return to prior/new reviewers | Reviewer directory and invite service can technically choose any Reviewer                                | DISCONNECTED; no round-copy/reinvite action or reviewer-history UI                                                                               |

**PROPOSED:** `ReviewRound` owns round number, manuscript version, status, dates, minimum reports, and initiating/closing editor. Assignments, reports, recommendations, and decisions must reference it. Submitted `ManuscriptVersion` rows and their approved files become immutable. A revision submission transaction creates the next version, links the `RevisionRequest`, stores response/clean/marked files, locks the version, and advances to either direct decision or a new round.

## 13. Open-Access Publication Audit

### Repository evidence

- **PARTIAL:** `ProductionRecord`, `Volume`, `Issue`, and `PublishedArticle` exist in Prisma.
- **PARTIAL:** `Manuscript` and `PublishedArticle` have DOI/date/volume/issue/page/public URL fields; `FileCategory` includes `PUBLISHED_ARTICLE` and `FileVisibility.PUBLIC`.
- **PARTIAL:** the authenticated manuscript list can search by DOI through `ManuscriptsService.list`.
- **MISSING:** no NestJS publication module/controller/service, no unauthenticated journal/volume/issue/article/search endpoint, and no publication transaction.
- **MISSING:** no Next.js route for a public journal home, year archive, volume, issue, article, search, PDF, supplement, correction, or retraction. The root route is an authenticated workspace redirect.
- **MISSING:** no HTML full-text model/renderer, structured references, citation export, public metadata DTO, or stable slug/canonical URL policy.
- **MISSING:** no relation from `PublishedArticle` to the final `ManuscriptVersion` or final HTML/PDF `ManuscriptFile`; HTML and PDF cannot be proven to represent the same version of record.
- **MISSING:** no copyright holder, license name/URL/version, article number, received/revised/accepted date snapshot, corresponding-author publication contact policy, supplementary-publication policy, or accessibility metadata.
- **MISSING:** no correction, expression-of-concern, withdrawal-after-publication, or retraction record and no persistent publication history.

**PROPOSED architecture:** publication is an immutable release of one accepted/proof-approved `ManuscriptVersion`. A `Publication` aggregate should snapshot public metadata and point to one final HTML representation and one final PDF, while retaining internal links to source records. Public routes read only released records and use stable canonical URLs independent of mutable titles.

## 14. DOI and Crossref Audit

| Requirement                              | Current evidence                                                                       | Assessment                                        |
| ---------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------- |
| DOI prefix/suffix                        | only complete optional strings on `Manuscript`, `ProductionRecord`, `PublishedArticle` | MISSING structured prefix/suffix                  |
| Complete DOI                             | three duplicate optional fields                                                        | PARTIAL; no canonical owner or uniqueness         |
| DOI target URL                           | `PublishedArticle.publicUrl` only                                                      | PARTIAL; no invariant that it is the landing page |
| Registration status/date                 | none                                                                                   | MISSING                                           |
| Crossref deposit status/response         | none                                                                                   | MISSING                                           |
| Last metadata update                     | generic `PublishedArticle.updatedAt` only                                              | MISSING DOI/Crossref-specific timestamp           |
| DOI service/resolution                   | no module/service/controller                                                           | MISSING                                           |
| Crossref XML generation/API              | no source reference to Crossref                                                        | MISSING                                           |
| Deposit request/response storage         | none                                                                                   | MISSING                                           |
| Relation updates/corrections/retractions | none                                                                                   | MISSING                                           |

No repository evidence supports successful DOI registration, and the UI must not present a DOI as registered based only on a string entered through `ProductionController`.

**PROPOSED:** keep a canonical DOI record with prefix, suffix, normalized full DOI, landing-page target, state (`DRAFT`, `RESERVED`, `DEPOSIT_PENDING`, `DEPOSITED`, `FAILED`, `UPDATED`, `RETIRED`), timestamps, provider/depositor identity, attempt count, and confirmed response. Persist every Crossref deposit request hash/XML, response/body, HTTP/status code, batch/deposit ID, and retry. Generate metadata from the immutable publication snapshot, not live editorial rows. DOI targets must be public article landing pages.

## 15. Indexing-Readiness Audit

| Area                | Evidence                                                                                                    | Assessment and proposal                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Stable public URLs  | `PublishedArticle.publicUrl` only; no router                                                                | MISSING; PROPOSED `/journal/{journal}/article/{articleId-or-slug}` canonical route |
| Sitemap             | no `sitemap.ts`, XML route, or generator in `apps/web`                                                      | MISSING                                                                            |
| Robots              | no `robots.ts` or robots file                                                                               | MISSING                                                                            |
| Citation meta tags  | root `metadata` only has site title/description                                                             | MISSING all `citation_*` article tags                                              |
| Structured metadata | no JSON-LD/ScholarlyArticle or machine-readable article API                                                 | MISSING                                                                            |
| English metadata    | `Manuscript.language` and journal default/support language fields exist                                     | PARTIAL; no separate translated title/abstract records or publication validation   |
| References          | no reference model/parser/public renderer                                                                   | MISSING                                                                            |
| Editorial board     | `EditorialBoardMember` model; legacy authenticated dashboard route                                          | DISCONNECTED; no public board page                                                 |
| Policies/guidelines | no public routes for peer review, ethics, OA, copyright/license, frequency, author guidelines, or archiving | MISSING                                                                            |
| Accessibility       | no public full-text/PDF rendering path to inspect                                                           | MISSING validation plan                                                            |

**PROPOSED article head metadata:** emit `citation_title`, repeated `citation_author`, repeated `citation_author_institution`, `citation_publication_date`, `citation_journal_title`, `citation_issn`, `citation_volume`, `citation_issue`, `citation_firstpage` or `citation_article_number`, `citation_doi`, `citation_pdf_url`, `citation_abstract_html_url`, and `citation_language`, plus canonical URL, Dublin Core where useful, OpenGraph, and schema.org `ScholarlyArticle`. Values must come from the publication snapshot and match Crossref/PDF metadata.

## 16. Notifications, Communications, Email, and Audit

### Actual components

- **EXISTING:** `CommunicationLog`, `EmailTemplate`, `EmailQueue`, `DeliveryStatus`, `CommunicationsService.logSystemEmail`, and `EmailProcessor`.
- **EXISTING:** BullMQ email attempts use five exponential retries; success/failure updates queue and communication records. Workflow data commits before asynchronous SMTP processing, so later email failure does not roll back the editorial action.
- **EXISTING:** `ReminderRule`, `ReminderExecution`, `RemindersService`, and `ReminderProcessor` for Reviewer deadlines.
- **EXISTING:** `AuditLog` and `AuditService.log`.
- **DISCONNECTED:** `Notification` model has no service, controller, event subscriber, or frontend.

### Current event coverage

| Event                                      | Notification | Communication/email attempt                    | Audit                                | Assessment                             |
| ------------------------------------------ | ------------ | ---------------------------------------------- | ------------------------------------ | -------------------------------------- |
| Register/login                             | none         | none                                           | register/login audit in Auth service | PARTIAL                                |
| Workspace switch/logout-all/password reset | none         | none                                           | yes                                  | EXISTING audit only                    |
| Draft create/update                        | none         | none                                           | yes                                  | PARTIAL                                |
| Final submit                               | none         | communication row only, no `EmailQueue`/BullMQ | yes                                  | DISCONNECTED delivery                  |
| Screening outcome                          | none         | none                                           | screening stored as audit row        | PARTIAL; no status history             |
| Editor assignment                          | none         | none                                           | none                                 | MISSING operation                      |
| Reviewer invitation                        | none         | queued communication/email                     | yes                                  | PARTIAL, no editor/author event policy |
| Reviewer accept/decline                    | none         | none                                           | yes                                  | PARTIAL                                |
| Reminder                                   | none         | queued communication/email                     | no workflow audit                    | PARTIAL                                |
| Review final submit/reopen                 | none         | none                                           | none                                 | MISSING events                         |
| HE recommendation                          | none         | none                                           | none                                 | MISSING operation                      |
| Editorial decision                         | none         | queued author communication/email              | yes                                  | PARTIAL; no in-app notification        |
| Revision submit                            | none         | none                                           | none                                 | MISSING operation                      |
| Production/proof/publication               | none         | manual communication possible                  | no automated audit                   | MISSING event integration              |

### Audit gaps

`AuditService.log` accepts actor ID, action, entity, old/new values, request ID, IP, and user agent, but most callers provide only actor/action/entity and small values. The model lacks active role, manuscript/journal/session IDs, event metadata, and integrity chaining. Direct writes in screening and draft operations bypass the service; report/production operations omit audit entirely.

**PROPOSED:** a transactional workflow event/outbox created with each state mutation should fan out to `Notification`, `CommunicationLog`, `EmailQueue`, and append-only `AuditLog`. SMTP failure changes delivery records only. Every audit event should include actor, active role assignment, session/request/correlation IDs, journal/manuscript/version/round, action, old/new state, immutable metadata, and server timestamp.

## 17. Test Inventory

### Unit/component tests

- **EXISTING:** `packages/shared/src/permissions.spec.ts` verifies required roles, admin permission completeness, Auditor read-only permissions, and role selection behavior.
- **EXISTING:** `packages/shared/src/workflow.spec.ts` verifies identifiers, author ordering, and one invalid transition case.
- **EXISTING:** `apps/api/src/common/rbac.guard.spec.ts` verifies union permissions, immediate role removal, revoked sessions, and deactivated accounts.
- **EXISTING:** auth tests: `apps/api/src/modules/auth/auth.service.spec.ts`, `auth.controller.spec.ts`.
- **EXISTING:** resource tests: manuscript redaction/authorization, decision scope, reviewer self-author rejection, screening scope, file visibility, review schedule scope, dashboard scope, and safe user selection in their corresponding `apps/api/src/modules/**/*.spec.ts` files.
- **EXISTING:** bootstrap/health tests: `apps/api/src/main.spec.ts`, `apps/api/src/health.controller.spec.ts`.
- **EXISTING:** `apps/api/test/security.spec.ts` verifies duplicate corresponding Authors/emails and sequential Author ordering; it is a focused invariant test, not a full security integration suite.
- **EXISTING:** web unit/component tests: `apps/web/lib/api-client.test.ts`, `apps/web/lib/workspaces.test.ts`, `apps/web/components/submission-wizard.test.tsx`.

### Integration/end-to-end tests

- **EXISTING:** `apps/api/test/rbac.e2e-spec.ts` logs in all eight roles, checks dashboard routes/data, checks selected denials, double-blind top-level redaction, production scope, role switch persistence/removal, deactivation, and Author draft create/save.
- **EXISTING:** `apps/web/e2e/role-workspaces.spec.ts` checks role redirects/navigation/refresh, logout, Author direct URL/API denial, Auditor mutation denial, and multi-role workspace persistence.
- **EXISTING:** `.github/workflows/ci.yml` provides PostgreSQL/Redis and runs the broad repository commands.

### Missing test coverage

- **MISSING:** real file upload/finalize/object download and metadata sanitation tests.
- **MISSING:** Reviewer cannot access files before acceptance, after decline/cancel, or outside current round.
- **MISSING:** complete screening checklist/action/status/history/event tests.
- **MISSING:** Handling Editor assignment/replacement and workload/conflict tests.
- **MISSING:** two-reviewer invitation, decline/replacement, expiration, and completion aggregation scenario.
- **MISSING:** structured review form validation, recommendation enum, confidential/author comment read-path tests, and attachment tests.
- **MISSING:** HE recommendation tests.
- **MISSING:** decision role matrix, included Author comments, and invalid state prerequisites.
- **MISSING:** revision v2+, round 2+, reviewer reuse/new Reviewer, and immutable prior-version tests.
- **MISSING:** production/proof Author approval and publication transaction tests.
- **MISSING:** public unauthenticated article/issue/volume/search, HTML/PDF consistency, citation metadata, sitemap, DOI/Crossref, correction/retraction tests.
- **MISSING:** active-role isolation tests expecting Reviewer workspace to lose Author permissions; current guard test expects the opposite.

No tests were executed for this documentation-only audit because the requested validation forbids database data changes and the integration suites mutate seeded data during setup/cleanup. Test files and CI configuration were inspected statically; no pass claim is made here.

## 18. Working Components

The following **18 EXISTING components** were verified from implementation and focused test evidence. "Working" here means an implemented, connected baseline, not full target completeness.

1. npm workspace dependency/build structure.
2. NestJS/Prisma module composition and PostgreSQL client integration.
3. Login, registration, session-bound access token, refresh rotation, logout, and logout-all services.
4. Eight required role definitions, seeded mappings, and default workspace routes.
5. Assigned-role validation and persisted multi-role workspace switching.
6. Per-request session revocation, role removal, and account deactivation checks.
7. Permission-filtered frontend workspace navigation and protected AppShell routes.
8. Role-specific dashboard endpoints backed by real Prisma queries.
9. Author-owned manuscript draft creation and update.
10. Ordered manuscript authors, keywords, and JEL classification persistence.
11. Final v1 submission locking with status history and audit baseline.
12. Ownership/assignment/journal/production-scoped manuscript list and detail queries.
13. Reviewer directory and workload fields.
14. Reviewer invitation plus ownership/conflict/duplicate baseline checks and accept/decline response.
15. Review report draft, final lock, and authorized reopen baseline.
16. Editorial decision persistence with status/history, revision-request scaffold, author communication, and audit.
17. Communication log, durable email queue, BullMQ processor, and Reviewer reminders.
18. File visibility filtering and short-lived signed-download URL baseline.

## 19. Partial or Disconnected Components

The audit found **22 PARTIAL or DISCONNECTED components**:

1. Active role is persisted but backend permissions/journal scopes are unioned across all assigned roles.
2. Login return URL can override the role route and send an Author to an unauthorized workspace.
3. System Administrator has automatic editorial permissions; Managing Editor cannot approve/send decisions.
4. User, role, and most journal administration screens/APIs are read-only or static.
5. Author declarations are packed into `Manuscript.notes`; required Author metadata is incomplete.
6. Submission files are metadata-only, all original-manuscript/editor-only, and title page is not required.
7. Submitted v1 locking exists, but draft `submittedAt` semantics and related-file immutability are inconsistent.
8. Screening directly writes manuscript/audit rows without formal record, history, transition, or events.
9. `EditorAssignment`/`EditorialBoardMember` models exist but assignment management is disconnected.
10. Reviewer search ignores `jelCode` and does not calculate manuscript-specific conflicts.
11. Invitations directly change manuscript status without minimum reviewers, history, round, or notification.
12. Reviewer file scope does not require accepted invitation/confidentiality state.
13. Review forms exist but report DTOs do not bind/validate a form; recommendation is a free string.
14. Review submission/reopen omits audit, communication, notification, attachments, and completion aggregation.
15. Handling Editor recommendation is only an optional string inside final decision creation.
16. Decision workflow lacks round/approval separation; Author-facing included comments are hidden by default redaction logic.
17. `RevisionRequest` and revision file categories exist without revision submission/version APIs or UI.
18. Status adjacency is centralized, but role/prerequisite/side-effect enforcement is scattered and bypassed.
19. Production record upsert is disconnected from manuscript transitions, files, proof Author actions, and audit/events.
20. Volume/Issue/PublishedArticle/DOI fields are disconnected from application and public routes.
21. `Notification` is schema-only; communications/audit coverage is inconsistent and reminder idempotency is coarse.
22. Several frontend editorial/communications/schedule/admin buttons are static, and editorial-board/section-editor routes are legacy/disconnected.

## 20. Missing Components

The audit found **19 MISSING target components**:

1. Active-role-scoped backend authorization policy.
2. Real object upload/finalize pipeline with malware and metadata sanitation.
3. Enforced anonymized manuscript/title-page/supplement separation and editor anonymity approval.
4. Formal editorial screening entity and integrated action service.
5. Handling Editor assignment/replacement/end API and UI.
6. First-class review round model and lifecycle.
7. Typed Reviewer recommendation including `RESUBMIT_FOR_REVIEW`.
8. First-class Handling Editor recommendation record/action.
9. Revision submission service creating immutable v2+ plus response-to-reviewers files.
10. Additional-round orchestration and Reviewer reuse/new selection.
11. Author proof approval/correction request and proof-cycle history.
12. Integrated production workflow and version-of-record release.
13. Public journal, year, volume, issue, article, search, PDF, supplement, and citation routes.
14. HTML full text, structured references, and HTML/PDF version consistency.
15. Copyright/license and open-access publication metadata.
16. DOI lifecycle and Crossref generation/deposit/response integration.
17. Correction, retraction, and persistent publication-history workflow.
18. Citation metadata, JSON-LD, sitemap, robots, and indexing-policy/public policy pages.
19. Connected in-app notification service/API/UI and transactional workflow event/outbox.

## 21. Proposed Role-Permission Matrix

Legend used in every cell:

- `CA/PA`: **CURRENTLY ALLOWED / PROPOSED ALLOWED**
- `CA/PD`: **CURRENTLY ALLOWED / PROPOSED DENIED**
- `CD/PA`: **CURRENTLY DENIED / PROPOSED ALLOWED**
- `CD/PD`: **CURRENTLY DENIED / PROPOSED DENIED**
- `CU/PA`: **CURRENTLY UNIMPLEMENTED / PROPOSED ALLOWED**
- `CU/PD`: **CURRENTLY UNIMPLEMENTED / PROPOSED DENIED**

"Currently allowed" reflects both the seeded permission matrix and an implemented route where one exists. "Currently unimplemented" means a permission/model may exist but no complete callable action exists.

| Action                                                             | System Admin | Author | Managing Editor | EIC   | Handling Editor | Reviewer                | Production Editor | Auditor |
| ------------------------------------------------------------------ | ------------ | ------ | --------------- | ----- | --------------- | ----------------------- | ----------------- | ------- |
| View own workspace dashboard                                       | CA/PA        | CA/PA  | CA/PA           | CA/PA | CA/PA           | CA/PA                   | CA/PA             | CA/PA   |
| Switch to an assigned active role                                  | CA/PA        | CA/PA  | CA/PA           | CA/PA | CA/PA           | CA/PA                   | CA/PA             | CA/PA   |
| Use permissions from another assigned role without switching to it | CA/PD        | CA/PD  | CA/PD           | CA/PD | CA/PD           | CA/PD                   | CA/PD             | CA/PD   |
| Create/manage/deactivate users                                     | CU/PA        | CD/PD  | CD/PD           | CD/PD | CD/PD           | CD/PD                   | CD/PD             | CD/PD   |
| Assign/remove roles                                                | CU/PA        | CD/PD  | CD/PD           | CD/PD | CD/PD           | CD/PD                   | CD/PD             | CD/PD   |
| Manage technical/journal configuration                             | CA/PA        | CD/PD  | CD/PD           | CD/PD | CD/PD           | CD/PD                   | CD/PD             | CD/PD   |
| View complete audit logs                                           | CA/PA        | CD/PD  | CD/PD           | CD/PD | CD/PD           | CD/PD                   | CD/PD             | CA/PA   |
| Create/save own draft                                              | CA/PD        | CA/PA  | CD/PD           | CD/PD | CD/PD           | CD/PD                   | CD/PD             | CD/PD   |
| Submit own manuscript                                              | CA/PD        | CA/PA  | CD/PD           | CD/PD | CD/PD           | CD/PD                   | CD/PD             | CD/PD   |
| View own manuscript/Author comments                                | CA/PD        | CA/PA  | CD/PD           | CD/PD | CD/PD           | CD/PD                   | CD/PD             | CA/PA   |
| Withdraw own eligible manuscript                                   | CU/PD        | CU/PA  | CD/PD           | CD/PD | CD/PD           | CD/PD                   | CD/PD             | CU/PA   |
| Perform initial screening                                          | CA/PD        | CD/PD  | CA/PA           | CA/PA | CD/PD           | CD/PD                   | CD/PD             | CD/PD   |
| Return/desk reject/approve for review                              | CA/PD        | CD/PD  | CA/PA           | CA/PA | CD/PD           | CD/PD                   | CD/PD             | CD/PD   |
| Assign/replace Handling Editor                                     | CU/PD        | CD/PD  | CU/PA           | CU/PA | CD/PD           | CD/PD                   | CD/PD             | CU/PA   |
| View all journal editorial manuscripts                             | CA/PD        | CD/PD  | CA/PA           | CA/PA | CD/PD           | CD/PD                   | CD/PD             | CA/PA   |
| View assigned manuscript                                           | CA/PD        | CD/PD  | CA/PA           | CA/PA | CA/PA           | CA/PA                   | CD/PD             | CA/PA   |
| Search/match Reviewers                                             | CA/PD        | CD/PD  | CA/PA           | CA/PA | CA/PA           | CD/PD                   | CD/PD             | CU/PA   |
| Invite/replace/cancel Reviewers                                    | CA/PD        | CD/PD  | CA/PA           | CA/PA | CA/PA           | CD/PD                   | CD/PD             | CD/PD   |
| Accept/decline own invitation                                      | CA/PD        | CD/PD  | CD/PD           | CD/PD | CD/PD           | CA/PA                   | CD/PD             | CU/PA   |
| Access accepted anonymized files                                   | CA/PD        | CD/PD  | CA/PA           | CA/PA | CA/PA           | CA/PA                   | CD/PD             | CU/PA   |
| Save/submit own structured review                                  | CA/PD        | CD/PD  | CD/PD           | CD/PD | CD/PD           | CA/PA                   | CD/PD             | CU/PA   |
| View confidential Reviewer comments                                | CA/PD        | CD/PD  | CA/PA           | CA/PA | CA/PA           | CD/PD                   | CD/PD             | CU/PA   |
| Reopen submitted review                                            | CA/PD        | CD/PD  | CA/PA           | CA/PA | CD/PD           | CD/PD                   | CD/PD             | CD/PD   |
| Submit Handling Editor recommendation                              | CU/PD        | CD/PD  | CD/PD           | CD/PD | CU/PA           | CD/PD                   | CD/PD             | CU/PA   |
| Issue/send editorial decision                                      | CA/PD        | CD/PD  | CD/PA           | CA/PA | CD/PD           | CD/PD                   | CD/PD             | CU/PA   |
| Submit revised version/response                                    | CU/PD        | CU/PA  | CD/PD           | CD/PD | CD/PD           | CD/PD                   | CD/PD             | CU/PA   |
| Start/close another review round                                   | CU/PD        | CD/PD  | CU/PA           | CU/PA | CU/PA           | CD/PD                   | CD/PD             | CU/PA   |
| Manage accepted manuscript production                              | CA/PD        | CD/PD  | CD/PD           | CD/PD | CD/PD           | CD/PD                   | CA/PA             | CU/PA   |
| Approve/request proof correction                                   | CU/PD        | CU/PA  | CD/PD           | CD/PD | CD/PD           | CD/PD                   | CD/PD             | CU/PA   |
| Enter DOI/publication metadata                                     | CU/PD        | CD/PD  | CD/PD           | CD/PD | CD/PD           | CD/PD                   | CU/PA             | CU/PA   |
| Publish version of record                                          | CU/PD        | CD/PD  | CD/PD           | CD/PD | CD/PD           | CD/PD                   | CU/PA             | CU/PA   |
| Modify editorial or production records                             | CA/PD        | CD/PD  | CA/PA           | CA/PA | CA/PA           | CA/PA (own review only) | CA/PA             | CD/PD   |

Notes:

- **PROPOSED:** System Administrators retain user/system/journal technical administration and full audit/health visibility, but editorial and production actions require a separately assigned active editorial/production role.
- **PROPOSED:** Auditors gain read-only projections for every listed workflow record, including reviews and assignments, while every mutation remains denied.
- **PROPOSED:** EIC and Managing Editor can issue decisions. Journal policy may require EIC approval for specific decisions, represented as a workflow rule rather than an accidental permission omission.
- **PROPOSED:** Handling Editors can manage Reviewer assignments and recommend, but cannot issue the final decision unless separately assigned EIC/Managing Editor and switched to that role.

## 22. Proposed Status-Transition Matrix

This is the target action matrix. Existing enum names should initially be mapped rather than renamed in place. Every action is a backend transaction that creates status history, audit, and an outbox event; notification/email failures do not roll back workflow data.

| Current status | Action | Next status | Permitted active role | Required fields/files/records | Records and events created | Current evidence | Required implementation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `DRAFT` | `SUBMIT_MANUSCRIPT` | `SUBMITTED` | Author owner | title, abstract, type, keywords/JEL policy, ordered authors/corresponding author, declarations/confirmations; safe approved `ANONYMOUS_MANUSCRIPT` and private `TITLE_PAGE` | lock version/files; status history; Author receipt + editorial notification; queued communication/email; `manuscript.submitted` audit | PARTIAL `submitFinal` | Enforce real uploads/categories/scans, title page, confirmations, event/outbox |
| `SUBMITTED` | `START_SCREENING` | `INITIAL_SCREENING` | Managing Editor/EIC | submitted locked version and required files | `EditorialScreening`; history; assignee notification; audit | Current `ADMINISTRATIVE_CHECK` only | Formal screening service and mapped status |
| `INITIAL_SCREENING` | `RETURN_FOR_CORRECTION` | `RETURNED_FOR_CORRECTION` | Managing Editor/EIC | completed checklist, reason, Author-visible correction letter | screening result; history; Author notification/communication/email; audit | PARTIAL direct screening update | Central transition with required checklist/letter |
| `INITIAL_SCREENING` | `DESK_REJECT` | `DESK_REJECTED` | Managing Editor/EIC | completed checklist, decision letter/reason | immutable decision; history; Author notification/communication/email; audit | PARTIAL screening status and decision service overlap | One desk-decision path and role rule |
| `INITIAL_SCREENING` | `APPROVE_FOR_REVIEW` | `AWAITING_HANDLING_EDITOR` | Managing Editor/EIC | checklist passed; anonymity approval for review files | screening result; history; editorial notification; audit | PARTIAL maps to `AWAITING_EDITOR_ASSIGNMENT` | File approval + transition service |
| `AWAITING_HANDLING_EDITOR` | `ASSIGN_HANDLING_EDITOR` | `HANDLING_EDITOR_ASSIGNED` | Managing Editor/EIC | eligible active HE, journal role, workload/capacity, no conflict | close prior assignment if replacement; active `EditorAssignment`; HE notification/communication/email; history; audit | DISCONNECTED model only | Assignment module/API/UI and constraints |
| `HANDLING_EDITOR_ASSIGNED` | `BEGIN_REVIEWER_SELECTION` | `REVIEWER_SELECTION` | Assigned Handling Editor | active assignment; approved anonymous files; open round | `ReviewRound` if first round; history; audit | Generic adjacency only | Round creation and assigned-resource policy |
| `REVIEWER_SELECTION` | `SEND_INVITATIONS` | `REVIEWERS_INVITED` | Assigned Handling Editor | round; default minimum two eligible non-conflicted Reviewers; invitation/review deadlines | assignments; invitation communications/emails/notifications; history; audit | PARTIAL one-at-a-time invite | Batch/round rules and event aggregation |
| `REVIEWERS_INVITED` | `REPLACE_DECLINED_OR_EXPIRED` | `REVIEWERS_INVITED` | Assigned Handling Editor | declined/expired assignment; eligible replacement | cancel/close old; new assignment; notifications/emails; audit | Invite can add another Reviewer | Explicit replace/cancel/expiry action |
| `REVIEWERS_INVITED` | `MINIMUM_REVIEWERS_ACCEPTED` | `UNDER_REVIEW` | System action after Reviewer responses | round minimum accepted; confidentiality accepted; approved files available | round start; history; HE notification; audit | MISSING aggregation | Assignment event handler/transition |
| `UNDER_REVIEW` | `SUBMIT_REVIEW` | `UNDER_REVIEW` | Assigned Reviewer | all required form answers, typed recommendation, author comments, declarations; optional anonymous attachment | locked report/answers; assignment complete; HE notification; acknowledgment communication/email; audit | PARTIAL report lock | Form/recommendation/file validation and events |
| `UNDER_REVIEW` | `REQUIRED_REVIEWS_COMPLETE` | `REVIEWS_COMPLETED` | System action | round minimum completed reports; no required outstanding assignment | close report collection; history; HE notification; audit | MISSING aggregate status | Round completion evaluator |
| `REVIEWS_COMPLETED` | `REQUEST_HE_RECOMMENDATION` | `HANDLING_EDITOR_RECOMMENDATION_PENDING` | System/Managing Editor/EIC | closed round and readable reports | task notification; history; audit | MISSING status/action | Recommendation module and state |
| `HANDLING_EDITOR_RECOMMENDATION_PENDING` | `SUBMIT_HE_RECOMMENDATION` | `EDITORIAL_DECISION_PENDING` | Assigned Handling Editor | typed recommendation, rationale, report/round snapshot | immutable `HandlingEditorRecommendation`; editor notification/communication; history; audit | MISSING; string on decision only | First-class model/API/UI |
| `EDITORIAL_DECISION_PENDING` | `ISSUE_MINOR_REVISION` | `MINOR_REVISION` | Managing Editor/EIC | recommendation reviewed, decision letter, selected Author comments, due date | decision + revision request; Author notification/communication/email; history; audit | PARTIAL decision create | Round link, role fix, safe comment projection |
| `EDITORIAL_DECISION_PENDING` | `ISSUE_MAJOR_REVISION` | `MAJOR_REVISION` | Managing Editor/EIC | same as minor revision | same record/event set | PARTIAL | Same centralized decision path |
| `EDITORIAL_DECISION_PENDING` | `REJECT` | `REJECTED` | Managing Editor/EIC | decision letter and rationale | immutable decision; Author events; history; audit | PARTIAL | Round/approval and event rules |
| `EDITORIAL_DECISION_PENDING` | `ACCEPT` | `ACCEPTED` | Managing Editor/EIC | final decision letter; all mandatory reviews/recommendation or documented waiver | immutable decision; Author/production notifications; history; audit | PARTIAL | Acceptance prerequisites and production handoff |
| `MINOR_REVISION` or `MAJOR_REVISION` | `SUBMIT_REVISION` | `REVISION_SUBMITTED` | Author owner | revised metadata; safe clean revised manuscript; response letter; marked version if required; declarations | new locked `ManuscriptVersion`; file links; close revision request; history; editorial notification/communication/email; audit | MISSING API/UI | Revision service and v2+ transaction |
| `REVISION_SUBMITTED` | `SEND_TO_DECISION_WITHOUT_REREVIEW` | `EDITORIAL_DECISION_PENDING` | Managing Editor/EIC or assigned HE per policy | documented no-rereview rationale; HE recommendation if policy requires | recommendation/task/history/events/audit | Generic adjacency only | Policy-driven action |
| `REVISION_SUBMITTED` | `START_ADDITIONAL_ROUND` | `RE_REVIEW` | Managing Editor/EIC/assigned HE per policy | new `ReviewRound`; approved anonymous revised files; selected prior/new Reviewers | round + assignments/invitations; notifications/emails; history; audit | MISSING | Round copy/select workflow |
| `RE_REVIEW` | `REQUIRED_REVIEWS_COMPLETE` | `REVIEWS_COMPLETED` | System action | round 2+ completion criteria | close round review collection; history; HE notification; audit | MISSING | Reuse round completion evaluator |
| `ACCEPTED` | `START_PRODUCTION` | `IN_PRODUCTION` | Production Editor | accepted decision/version, production assignment, rights/license request | `ProductionRecord`; production task/Author notification; history; audit | PARTIAL record upsert | Production service and handoff transaction |
| `IN_PRODUCTION` | `SEND_PROOF` | `PROOF_SENT_TO_AUTHOR` | Production Editor | copyedited/typeset safe proof tied to accepted version; proof deadline | `ProofCycle`; Author notification/communication/email; history; audit | DISCONNECTED proof category/date | Proof model/upload/send action |
| `PROOF_SENT_TO_AUTHOR` | `REQUEST_PROOF_CORRECTIONS` | `PROOF_CORRECTIONS_REQUESTED` | Corresponding Author | structured correction request/annotated proof before deadline | `ProofResponse`; production notification/communication; history; audit | MISSING | Author proof workspace/API |
| `PROOF_CORRECTIONS_REQUESTED` | `SEND_CORRECTED_PROOF` | `PROOF_SENT_TO_AUTHOR` | Production Editor | corrections applied and replacement proof | new proof-cycle revision; Author events; history; audit | MISSING | Repeatable proof cycles |
| `PROOF_SENT_TO_AUTHOR` | `APPROVE_PROOF` | `PROOF_APPROVED` | Corresponding Author | approval affirmation for current proof hash/version | immutable approval; production notification/communication; history; audit | MISSING | Approval action and integrity hash |
| `PROOF_APPROVED` | `COMPLETE_PUBLICATION_METADATA` | `READY_FOR_PUBLICATION` | Production Editor | canonical title/authors/affiliations/ORCID/abstract/keywords/JEL/dates; volume/issue/pages or article number; license/copyright; final HTML/PDF; DOI target | publication draft/snapshot; validation result; history; audit | MISSING | Publication aggregate/validator |
| `READY_FOR_PUBLICATION` | `PUBLISH` | `PUBLISHED` | Production Editor | proof approval; matching final HTML/PDF; stable URL; public files; DOI state allowed by policy; indexing validation | immutable publication release; public cache/sitemap event; notifications/communication; history; audit | MISSING | Atomic release/public API/routes |
| `DRAFT`, `RETURNED_FOR_CORRECTION`, `MINOR_REVISION`, `MAJOR_REVISION` | `WITHDRAW` | `WITHDRAWN` | Author owner | policy eligibility and reason | withdrawal record; editorial notification/communication; history; audit | Permission/enum only | Explicit endpoint and policy |
| `SUBMITTED` through pre-acceptance nonterminal states | `APPROVE_WITHDRAWAL` | `WITHDRAWN` | Managing Editor/EIC after Author request | request, policy check, reason | withdrawal decision; Author/editor events; history; audit | MISSING | Two-step withdrawal where required |

Terminal handling:

- `DESK_REJECTED`, `REJECTED`, and `WITHDRAWN` are closed editorial states; archival should be a retention flag/event, not an unsafe loss of semantic status.
- `PUBLISHED` is immutable as the version of record. Corrections and retractions create related publication notices and new metadata deposits without overwriting the released article.

### Required event contract for every proposed action

Each row creates an in-app `Notification`, a durable `CommunicationLog`, an `EmailQueue` attempt when that recipient/event is email-enabled, and the named append-only audit event. Internal system actions still create a communication record even if email is configured as `SKIPPED`.

| Action                              | Notification recipients                                          | Communication created                          | Audit event                                  |
| ----------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------- |
| `SUBMIT_MANUSCRIPT`                 | corresponding Author, Managing Editor/EIC inbox                  | submission receipt and new-submission alert    | `manuscript.submitted`                       |
| `START_SCREENING`                   | assigned/screening editor                                        | screening task opened                          | `screening.started`                          |
| `RETURN_FOR_CORRECTION`             | corresponding Author/coauthors per policy                        | technical-correction letter                    | `screening.returned_for_correction`          |
| `DESK_REJECT`                       | corresponding Author/coauthors per policy                        | desk-rejection decision letter                 | `decision.desk_rejected`                     |
| `APPROVE_FOR_REVIEW`                | editorial office                                                 | screening passed/HE assignment required        | `screening.approved_for_review`              |
| `ASSIGN_HANDLING_EDITOR`            | new HE, previous HE if replacement, editorial office             | HE assignment/replacement notice               | `editor_assignment.assigned` or `.replaced`  |
| `BEGIN_REVIEWER_SELECTION`          | assigned HE                                                      | Reviewer-selection task                        | `review_round.created`                       |
| `SEND_INVITATIONS`                  | each invited Reviewer, HE                                        | one invitation per Reviewer plus round summary | `reviewer_assignment.invited` per assignment |
| `REPLACE_DECLINED_OR_EXPIRED`       | replacement Reviewer, HE                                         | replacement invitation and closure notice      | `reviewer_assignment.replaced`               |
| `MINIMUM_REVIEWERS_ACCEPTED`        | HE                                                               | round entered review                           | `review_round.started`                       |
| `SUBMIT_REVIEW`                     | HE, submitting Reviewer                                          | report-received alert and acknowledgment       | `review_report.submitted`                    |
| `REQUIRED_REVIEWS_COMPLETE`         | HE                                                               | required reports complete                      | `review_round.reviews_completed`             |
| `REQUEST_HE_RECOMMENDATION`         | HE                                                               | recommendation task                            | `recommendation.requested`                   |
| `SUBMIT_HE_RECOMMENDATION`          | Managing Editor/EIC, HE                                          | recommendation submitted/acknowledged          | `recommendation.submitted`                   |
| `ISSUE_MINOR_REVISION`              | corresponding Author/coauthors per policy, HE                    | minor-revision decision letter                 | `decision.minor_revision`                    |
| `ISSUE_MAJOR_REVISION`              | corresponding Author/coauthors per policy, HE                    | major-revision decision letter                 | `decision.major_revision`                    |
| `REJECT`                            | corresponding Author/coauthors per policy, HE                    | rejection decision letter                      | `decision.rejected`                          |
| `ACCEPT`                            | corresponding Author/coauthors, HE, production inbox             | acceptance letter and production handoff       | `decision.accepted`                          |
| `SUBMIT_REVISION`                   | corresponding Author, assigned HE/editor                         | revision receipt and editorial alert           | `revision.submitted`                         |
| `SEND_TO_DECISION_WITHOUT_REREVIEW` | decision editor, HE                                              | direct-decision task/rationale record          | `revision.sent_to_decision`                  |
| `START_ADDITIONAL_ROUND`            | selected Reviewers, HE, corresponding Author status feed         | round invitations and rereview status          | `review_round.started_additional`            |
| `START_PRODUCTION`                  | Production Editor, corresponding Author                          | production started                             | `production.started`                         |
| `SEND_PROOF`                        | corresponding Author, Production Editor                          | proof notification with secure action link     | `proof.sent`                                 |
| `REQUEST_PROOF_CORRECTIONS`         | Production Editor, corresponding Author                          | correction request/receipt                     | `proof.corrections_requested`                |
| `SEND_CORRECTED_PROOF`              | corresponding Author, Production Editor                          | corrected proof notification                   | `proof.corrected_sent`                       |
| `APPROVE_PROOF`                     | Production Editor, corresponding Author                          | proof approval confirmation                    | `proof.approved`                             |
| `COMPLETE_PUBLICATION_METADATA`     | Production Editor/editorial office                               | publication-readiness validation result        | `publication.ready`                          |
| `PUBLISH`                           | Authors, editorial/production office, public cache/index workers | publication announcement/release record        | `publication.published`                      |
| `WITHDRAW`                          | editorial office, requesting Author                              | withdrawal request/confirmation                | `manuscript.withdrawn`                       |
| `APPROVE_WITHDRAWAL`                | Authors, HE/editorial office, assigned Reviewers if applicable   | approved withdrawal and assignment closures    | `manuscript.withdrawal_approved`             |

## 23. Database Gap Plan

No migration is created in Phase 1. The following is the **PROPOSED** design to refine into reviewed Prisma migrations.

### New enums

- `ReviewRoundStatus`: `PLANNED`, `INVITING`, `IN_REVIEW`, `REVIEWS_COMPLETE`, `RECOMMENDATION_PENDING`, `DECISION_PENDING`, `CLOSED`, `CANCELLED`.
- `ReviewerRecommendation`: `ACCEPT`, `MINOR_REVISION`, `MAJOR_REVISION`, `REJECT`, `RESUBMIT_FOR_REVIEW`.
- `HandlingEditorRecommendationType`: same editorial recommendation vocabulary plus a documented `NO_RECOMMENDATION` only if policy permits.
- `FileProcessingStatus`: `PENDING_UPLOAD`, `UPLOADED`, `SCANNING`, `QUARANTINED`, `SAFE`, `FAILED`.
- `AnonymityReviewStatus`: `NOT_REQUIRED`, `PENDING`, `APPROVED`, `REJECTED`.
- `ProofResponseType`: `APPROVED`, `CORRECTIONS_REQUESTED`.
- `PublicationStatus`: `DRAFT`, `VALIDATION_FAILED`, `READY`, `PUBLISHED`, `CORRECTED`, `RETRACTED`.
- `DoiRegistrationStatus`: `DRAFT`, `RESERVED`, `DEPOSIT_PENDING`, `DEPOSITED`, `FAILED`, `UPDATE_PENDING`, `UPDATED`, `RETIRED`.
- `CrossrefDepositStatus`: `QUEUED`, `SUBMITTED`, `ACCEPTED`, `FAILED`, `RETRY_SCHEDULED`.
- `PublicationRelationType`: Crossref-compatible correction/update/retraction relation vocabulary.
- `WorkflowEventDeliveryStatus`: `PENDING`, `PROCESSING`, `COMPLETED`, `PARTIAL_FAILURE`, `FAILED`.

### New models

| Model                                        | Proposed fields/relations                                                                                                                                                                                                  | Constraints/indexes                                                                                       |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `EditorialScreening`                         | manuscript/version, screener, checklist JSON or child items, scope/anonymity/ethics/conflict/plagiarism outcomes, decision, reason, completedAt                                                                            | index manuscript/time; one active/final screening per submitted version as policy requires                |
| `ReviewRound`                                | manuscript/version, roundNumber, status, started/closed dates, requiredReportCount, created/closed by                                                                                                                      | unique `(manuscriptId,roundNumber)`; unique or indexed `(versionId,roundNumber)`; status/deadline indexes |
| `HandlingEditorRecommendation`               | round/manuscript/version/editor, typed recommendation, rationale, submitted/locked timestamps, immutable snapshot                                                                                                          | unique final recommendation per round; index editor/time                                                  |
| `ManuscriptDeclaration` or typed fields      | funding, conflict, ethics, data availability, originality, not-elsewhere confirmation with actor/time/version                                                                                                              | unique declaration type per version; do not leave authoritative values in generic notes                   |
| `AuthorAffiliation`                          | Author/manuscript-author, institution, department, city/country, ROR ID, sequence                                                                                                                                          | unique ordered affiliation per manuscript author                                                          |
| `FileUpload`/expanded `ManuscriptFile`       | upload token/object version, processing status, detected MIME, scanner result, metadata report, sanitized object, display name, anonymity approval/by/time, content hash                                                   | unique bucket/key/object version; indexes processing/anonymity state; immutable hash after approval       |
| `ProofCycle`                                 | manuscript/accepted version, sequence, proof file, sent by/date/deadline, status                                                                                                                                           | unique `(manuscriptId,sequence)`; index status/deadline                                                   |
| `ProofResponse`                              | proof cycle, corresponding Author, type, notes, attachment, respondedAt, proof hash                                                                                                                                        | one final response per cycle; immutable after submit                                                      |
| `Publication`                                | manuscript/final version/issue, status, canonical URL/slug, title/abstract/language snapshot, received/revised/accepted/published dates, pages/article number, license/copyright/funding/conflict, final HTML/PDF file IDs | unique manuscript release; unique canonical URL; unique DOI relation; status/date indexes                 |
| `PublicationAuthor`/`PublicationAffiliation` | immutable public name/order/corresponding/ORCID/affiliation snapshot                                                                                                                                                       | unique publication/order; indexes normalized author/ORCID                                                 |
| `ArticleFullText`                            | publication, sanitized HTML/content format/version/hash                                                                                                                                                                    | unique publication/version; full-text search index consideration                                          |
| `ArticleReference`                           | publication, order, raw/formatted citation, DOI/URL/structured JSON                                                                                                                                                        | unique publication/order; DOI index                                                                       |
| `DoiRegistration`                            | publication, prefix/suffix/full DOI/target, status, registered/updated timestamps                                                                                                                                          | unique normalized DOI, prefix/suffix, target URL                                                          |
| `CrossrefDeposit`                            | DOI/publication, sequence, request XML/hash, response, provider IDs/status/attempt/schedule/timestamps                                                                                                                     | unique request hash/idempotency key; status/schedule index                                                |
| `PublicationRelation`                        | source publication/DOI, target DOI, relation type, notice publication                                                                                                                                                      | unique source-target-type                                                                                 |
| `WorkflowEvent`/outbox                       | event type, aggregate IDs, payload, correlation/request/session/active-role IDs, status/attempts/timestamps                                                                                                                | unique idempotency key; status/schedule and aggregate/time indexes                                        |

### Changes to existing models

- `UserRole`: add a real optional `journal` relation; decide whether global roles and journal roles may coexist; enforce one primary active assignment per user with a database constraint where supported.
- `Manuscript`: add typed received/revised/accepted dates and withdrawal metadata; replace unbound `handlingEditorId`/`sectionEditorId` as authoritative assignment state with relations/history; retain legacy scalars during compatibility rollout.
- `ManuscriptVersion`: make draft/submission timestamps semantically correct, add `revisionOfVersionId`, `revisionRequestId`, immutable/finalization fields, and a metadata hash.
- `ReviewerAssignment`: add `reviewRoundId`, invitation token/version, accepted-access timestamp, conflict evaluation, cancelled/replaced-by relations; unique `(reviewRoundId,reviewerId)` for non-cancelled assignments.
- `ReviewReport`: add round ID, typed recommendation, form/version ID, reviewer-attachment relation, submitted hash; enforce one current report per assignment.
- `RevisionRequest`: replace scalar file IDs with relations; add source decision/round and target submitted version; use a typed status.
- `EditorialDecision`: add round/recommendation/approval relations, `sentAt`, immutable hash, and decision sequence; remove generic recommendation string after migration.
- `Notification`: add user relation, manuscript/version/round links, action URL, delivery/read/dismiss state, and unique event-recipient key.
- `CommunicationLog`/`EmailQueue`: add workflow event/correlation/template snapshot, `RETRY_SCHEDULED`, next-attempt and terminal failure timestamps.
- `AuditLog`: add active role key/UserRole ID, journal/manuscript/version/round/session/correlation IDs, typed metadata, and optional previous-event hash/event hash.
- `ProductionRecord`: relate volume/issue/copyeditor, proof cycles, final files, publication, and license/copyright; remove duplicate canonical DOI ownership.
- `PublishedArticle`: migrate or replace with `Publication`; do not maintain three writable DOI sources.

### Migration and compatibility considerations

1. Inventory live status counts, duplicate DOI strings, version numbers, active editor/reviewer assignments, and file visibility before schema changes.
2. Add nullable relations/models first; backfill in deterministic batches; enforce non-null/unique constraints only after reconciliation.
3. Map current statuses to target semantics without destructive renaming. `ADMINISTRATIVE_CHECK`/`UNDER_INITIAL_EDITORIAL_REVIEW`, proof states, and archived records require manual policy decisions.
4. Backfill a synthetic round 1 only for manuscripts with coherent current version/assignment/report evidence; flag ambiguous rows for review.
5. Preserve every existing decision/report/version and legacy JSON snapshot. Never overwrite snapshots during normalization.
6. Reconcile duplicate `Manuscript.doi`, `ProductionRecord.doi`, and `PublishedArticle.doi` before adding a unique canonical DOI.
7. Existing metadata-only `ManuscriptFile` rows must not be marked safe/public automatically; mark them legacy/unverified.
8. Add database constraints for corresponding Author count, active assignment uniqueness, and immutable/final rows using PostgreSQL partial indexes/triggers only after application writes are compatible.
9. Deploy read compatibility first, dual-write briefly only where necessary, backfill, switch reads, then remove legacy fields in a later migration.
10. Risks include orphan scalar IDs, ambiguous historical status, fake/synthetic storage paths, author identity in JSON snapshots, and seed/test fixtures that assume v1/no-round behavior.

## 24. Backend Gap Plan

### Existing modules to modify

- `apps/api/src/common/rbac.guard.ts`: resolve the active `UserRole` only; derive role permissions and journal scope from it; reject stale/unassigned `activeRoleKey`; expose active assignment in `RequestUser`.
- `apps/api/src/common/permissions.decorator.ts`: retain simple permission metadata, but add all-of/policy support where needed.
- `apps/api/src/modules/auth/auth.service.ts`: return active-role-only permissions/scope, validate post-removal fallback, and record role/session context. Repair password reset with one-time hashed tokens and communication delivery.
- `apps/api/src/modules/manuscripts/manuscripts.service.ts`: delegate every state change to a transition service; replace metadata-only file linking; enforce immutable versions; add withdrawal and revision handoff.
- `apps/api/src/modules/manuscripts/dto.ts`: typed declarations, confirmations, author ORCID/affiliations, file references, enum actions; no free status strings.
- `apps/api/src/modules/operations/screening.controller.ts`: become a thin controller over a screening service; stop using `AuditLog` as the screening record.
- `apps/api/src/modules/reviewers/reviewers.controller.ts`: add manuscript/round-aware matching, JEL filtering, workload/conflict DTO, and safe response DTO.
- `apps/api/src/modules/reviewer-assignments/reviewer-assignments.service.ts`: require active assigned HE role, round, eligibility/conflict, batch minimum/deadlines; add cancel/replace/expire and accepted-access state.
- `apps/api/src/modules/operations/review-reports.controller.ts`: move logic to a service, bind a versioned form, validate required answers and typed recommendation, attach approved anonymous file, and emit events.
- `apps/api/src/modules/decisions/decisions.service.ts`: consume a locked recommendation/round, enforce decision role/policy, safely select Author comments, and use the transition/event service.
- `apps/api/src/modules/operations/production.controller.ts`: replace generic upsert with typed production/proof/publication commands.
- `apps/api/src/modules/communications/communications.service.ts`: consume outbox events, render immutable template snapshots, improve idempotency, and create delivery attempts independently of workflow success.
- `apps/api/src/modules/audit/audit.service.ts`: require standard workflow context and provide append-only event methods.

### Modules/services/controllers to add

| Proposed module/path          | Main responsibilities and routes/methods                                                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `modules/workflow`            | `ManuscriptTransitionService.execute(action, context)`, transition registry, precondition policies, transactional history/audit/outbox; no generic public status setter |
| `modules/editorial-screening` | `GET/PUT/POST complete` screening records and actions; checklist validation                                                                                             |
| `modules/editor-assignments`  | assign/replace/end Handling Editor; eligible editor/workload queries; resource policy                                                                                   |
| `modules/files`               | initiate/finalize upload, scan callbacks, anonymity review, list/download/public download; central `FileAccessPolicy`                                                   |
| `modules/review-rounds`       | create/start/close round, completion evaluator, return-to-reviewers/new-reviewers actions                                                                               |
| `modules/review-reports`      | form retrieval, draft save, submit, authorized reopen/read projections                                                                                                  |
| `modules/recommendations`     | assigned HE draft/submit/read immutable recommendation                                                                                                                  |
| `modules/revisions`           | revision requirements, Author v2+ draft/upload/submit, response letter, direct-decision/rereview handoff                                                                |
| `modules/notifications`       | list/unread/read/dismiss endpoints and event consumer                                                                                                                   |
| `modules/production`          | accepted intake, copyediting, proof cycles, Author proof response, metadata validation                                                                                  |
| `modules/publication`         | release validator/transaction, authenticated management and `@Public` journal/volume/issue/article/search/citation endpoints                                            |
| `modules/doi`                 | DOI canonicalization/reservation/status and Crossref payload/deposit/retry/status services                                                                              |

### Guards and policies

- `ActiveRoleGuard` or equivalent inside `RbacGuard`: one selected role assignment, one journal scope.
- `ManuscriptAccessPolicy`: owner, journal-wide editor, active HE assignment, accepted Reviewer assignment, production stage, or read-only Auditor projection.
- `WorkflowActionPolicy`: role + permission + current state + assignment + journal + required record evaluation.
- `FileAccessPolicy`: category + visibility + version/round + accepted assignment + anonymity approval + publication release.
- `ImmutableRecordPolicy`: block writes to submitted versions, submitted reports, recommendations, decisions, proof approvals, and publications except explicit reopen/supersede actions.

### DTO and integration rules

- Use `IsEnum`/Zod-shared enums for actions, statuses, decisions, recommendations, file categories, and proof responses; do not rely on TypeScript union annotations with `@IsString`.
- Return role-specific projection DTOs. Never load a full aggregate and rely only on object spreading for double-blind views.
- Put status, history, primary record, audit, and outbox writes in one Prisma transaction. Queue consumers create notification/communication/email attempts after commit.
- Keep email failure non-blocking; surface durable failed/retry status to authorized staff.

## 25. Frontend Gap Plan

### Existing files to modify

- `apps/web/app/login/page.tsx`: validate `redirect` against active-role route metadata/permissions; otherwise use `session.redirectTo`.
- `apps/web/lib/auth.tsx`: consume active-role-only permissions and handle stale-role/session responses consistently.
- `apps/web/lib/workspaces.ts`: add workflow pages by active role and remove/redirect legacy editorial-board/section-editor routes.
- `apps/web/components/app-shell.tsx`: connect alerts to Notifications API; preserve role switch; never treat menu hiding as authorization.
- `apps/web/components/submission-wizard.tsx`: replace free-text coauthor parser and metadata-only file input with structured authors/affiliations/ORCID, categorized uploads, declarations, autosave/resume, and final validation.
- `apps/web/app/manuscripts/page.tsx`: link to a role-appropriate manuscript detail route and status timeline.
- `apps/web/app/editor/review-schedule/page.tsx` and `editor/communications/page.tsx`: replace static rows/buttons with API data/actions.
- Admin pages under `apps/web/app/admin`: implement user/account/role/settings mutations with confirmation and audit feedback.

### Routes/pages/components to add

| Workspace           | Proposed routes and components                                                                                                                                                                                                                              |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Author              | `/author/manuscripts/[id]`, `/author/manuscripts/[id]/edit`, `/author/manuscripts/[id]/revision`, `/author/manuscripts/[id]/proof`; timeline, decisions/comments, structured Author/coauthor editor, categorized upload manager                             |
| Managing Editor/EIC | `/editor/submissions`, `/editor/manuscripts/[id]/screening`, `/editor/manuscripts/[id]/assignment`, `/editor/manuscripts/[id]/reviews`, `/editor/manuscripts/[id]/decision`; checklist, HE selector, round monitor, confidential reports, decision composer |
| Handling Editor     | `/handling-editor/manuscripts/[id]`, reviewer search/invite/replace, round monitor, report comparison, recommendation form                                                                                                                                  |
| Reviewer            | `/reviewer/invitations/[id]`, `/reviewer/assignments/[id]`, `/reviewer/assignments/[id]/report`; accept/decline/conflict, approved files, autosaved structured report, anonymous attachment                                                                 |
| Production          | `/production/manuscripts/[id]`, copyediting/files, proof cycle/send, metadata/DOI validation, publication preview/release                                                                                                                                   |
| Auditor             | read-only manuscript timeline/detail pages for assignment/report/decision/communication/audit projections                                                                                                                                                   |
| Public              | `/journal/[journal]`, `/journal/[journal]/years/[year]`, `/volume/[volume]`, `/issue/[issue]`, `/article/[article]`, `/search`, citation download and public supplement/PDF handlers                                                                        |

### API client work

Create typed methods in `apps/web/lib/api-client.ts` (or feature-specific clients) for uploads, draft autosave, screening actions, editor assignment, reviewer matching/invitations/responses, review forms/reports, recommendations, decisions, revisions, proof responses, notifications, publication metadata/release, DOI/Crossref status, and public reads. Keep generated/shared request/response schemas where practical and handle 409 transition conflicts distinctly from 401/403.

### Public page requirements

Public article pages must render publication snapshots server-side, emit canonical/citation/JSON-LD metadata, present title/authors/affiliations/corresponding Author/ORCID/abstract/keywords/JEL/dates/DOI/volume/issue/pages/funding/conflict/license/citation/references/full HTML, and link only released PDF/supplements. Public layout must be independent of `AuthProvider` and refresh-cookie middleware.

## 26. Security Plan

1. **Ownership authorization:** every Author draft/revision/proof action queries ownership/corresponding-author authority in the same transaction; return 404 for inaccessible resources.
2. **Active-role authorization:** derive permission and journal scope from only `UserSession.activeRoleKey` plus its active `UserRole`; invalidate/fallback immediately on role removal; require switching for another role's action.
3. **System Administrator isolation:** remove editorial permissions from the Administrator role; separately assigned editorial role is required and audited.
4. **Double-blind controls:** serve purpose-built Reviewer DTOs with no Author relation/snapshot; approve specific sanitized files per round; test every identity field and nested JSON.
5. **Signed file access:** authorize at request time, sign exact immutable object/version for a short interval, force safe download names, log access, and reject pre-acceptance/declined/cancelled/expired assignments.
6. **Upload security:** size/type quotas, content sniffing, checksum, malware scan/quarantine, document metadata removal, macro policy, object encryption, randomized keys, and no public bucket ACLs.
7. **Title-page restrictions:** always `EDITOR_ONLY` until production/public metadata release; never expose through Reviewer list/detail/signed URL or generic aggregate serialization.
8. **Reviewer assignment checks:** journal/round/HE assignment, active Reviewer, author/coauthor/email/institution/domain/declared conflicts, duplicate/history/capacity checks, and confidentiality acceptance.
9. **Confidential comments:** store separate fields, expose through distinct editor/Author DTOs, and snapshot exactly selected Author comments in the decision.
10. **Immutable versions:** lock version metadata and file set by hash on submit; revisions create new rows; explicit privileged reopen creates an audit event and never rewrites historical snapshots.
11. **Invalid transitions:** expose actions, not arbitrary next statuses; central registry enforces active role, state, assignment, required files/records, and optimistic concurrency/version.
12. **Audit integrity:** append-only permissions, complete actor/role/session/correlation context, database restrictions against update/delete, retention/export, and optional hash chaining/external archival.
13. **Rate limits:** tune auth/reset, search, upload initiation, signed URL, Reviewer response, public search/PDF, and Crossref retry limits; current global throttling is only a baseline.
14. **Public downloads:** release allowlist only, immutable/cacheable object version, safe content headers, range support, anti-path traversal, optional abuse controls, and no internal object metadata.
15. **Secrets/privacy:** SMTP/S3/Redis/JWT secrets remain environment-managed; logs must redact tokens, cookies, decision confidential text, and private Author/Reviewer data.
16. **Concurrency/idempotency:** idempotency keys per workflow command/event/recipient/round; database constraints prevent duplicate submission, assignment, decision, proof response, publication, or DOI deposit.

## 27. Test Strategy

### Unit tests

- Transition registry: every allowed/denied edge, role, prerequisite, side effect declaration, and mapping from current enum.
- Active-role resolver and permission matrix, including System Administrator/editor dual-role isolation.
- File policy for every role/category/visibility/assignment status/round/publication state.
- Double-blind projection serializers with nested JSON/filename/relationship leak fixtures.
- Reviewer conflict/matching, workload, deadline, round completion, recommendation, publication validator, DOI normalization, citation metadata, and Crossref builder.

### API integration tests

- PostgreSQL transaction tests for each action: primary record + status + history + audit + outbox atomicity.
- Upload initiate/finalize/scan/anonymity approve and signed-download authorization with an S3-compatible test service or deterministic adapter.
- Role/permission table-driven tests for all routes, direct URL-equivalent API calls, journal isolation, ownership, assignment, role removal, deactivation, and stale active role.
- Review form/report validation, locking/reopen, confidential projections, decline/replacement/expiry, and report-count completion.
- Revision/version/round 2 preservation, Reviewer reuse/new Reviewer, and immutable prior records.
- Production/proof cycles, matching final HTML/PDF version hashes, publication release, DOI/Crossref retry and response persistence.

### Frontend and end-to-end tests

- Component tests for structured authors, upload states, autosave/resume, screening, Reviewer invitation/report, recommendation/decision, revision, proof, metadata validation, and notification states.
- Playwright role workspaces with active-role-only permissions and login redirect compatibility.
- Strict double-blind browser/API tests: Reviewer never sees names, emails, ORCID, affiliations, title page, original filename, private supplements, confidential comments, or other Reviewer identities.
- Public tests without cookies: canonical article/issue/volume/search, citation tags/JSON-LD, PDF/supplements, sitemap/robots, correction/retraction notices.
- Accessibility checks for all workflow forms and public HTML article.

### Reliability/security tests

- SMTP unavailable/failed/retry: workflow succeeds, attempt is durable, UI reports failure to staff.
- Redis unavailable: outbox remains recoverable; workflow mutation is not lost or falsely emailed.
- Concurrent duplicate commands and replayed queue jobs are idempotent.
- Upload content mismatch, malware/quarantine, oversized files, object substitution, expired signed URLs, and filename injection.
- Authorization fuzz/table tests for arbitrary IDs and state changes; no hidden-button-only control.
- Migration rehearsal on anonymized production-like data with rollback/forward recovery evidence.

Completion evidence must include command output and counts for unit, integration, authorization, Playwright, API build, web build, migration validation, and one full seeded clean-environment scenario. Tests must not be weakened to accommodate defects.

## 28. Target End-to-End Test Scenario

The later implementation must execute this single integrated scenario against real API/database services. Each row states the primary expected evidence; the universal assertions below apply at every step.

| Step | Actor/action                                      | Primary expected evidence                                                                                              |
| ---- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1    | Author logs in                                    | active role `AUTHOR`, `/author/dashboard`, active-role-only permissions, session row                                   |
| 2    | Author creates a draft                            | owned `Manuscript(DRAFT)` and draft v1; history/audit                                                                  |
| 3    | Author adds metadata                              | title/abstract/keywords/JEL/type/declarations persisted; draft remains editable                                        |
| 4    | Author adds co-authors                            | ordered authors, affiliations, corresponding Author, ORCID snapshots; no duplicate order/email                         |
| 5    | Author uploads anonymized manuscript              | object scanned/sanitized/hashed; `ANONYMOUS_MANUSCRIPT`; not public                                                    |
| 6    | Author uploads separate title page                | `TITLE_PAGE`, editor-only; Reviewer policy denies it                                                                   |
| 7    | Author submits                                    | v1/files locked; `SUBMITTED`; receipt + editor notification/communication/audit                                        |
| 8    | Managing Editor sees submission                   | journal-scoped inbox; Reviewer/other Author cannot see it                                                              |
| 9    | Managing Editor screens                           | formal checklist; transition through `INITIAL_SCREENING`; history/events                                               |
| 10   | Managing Editor assigns Handling Editor           | active `EditorAssignment`; `HANDLING_EDITOR_ASSIGNED`; HE notified                                                     |
| 11   | Handling Editor invites two Reviewers             | round 1, two eligible assignments/deadlines, invitation attempts; `REVIEWERS_INVITED`                                  |
| 12   | Reviewer 1 accepts                                | confidentiality/conflict stored; approved round files become accessible to Reviewer 1                                  |
| 13   | Reviewer 2 declines                               | reason stored; no manuscript file access; HE notified                                                                  |
| 14   | Handling Editor invites Reviewer 3                | replacement linkage; second invitation; no duplicate active Reviewer                                                   |
| 15   | Reviewer 3 accepts                                | round reaches required accepted count; `UNDER_REVIEW`                                                                  |
| 16   | Reviewer 1 submits report                         | typed recommendation/form answers; report locked; separate confidential/Author comments                                |
| 17   | Reviewer 3 submits report                         | second locked report; completion evaluator sets `REVIEWS_COMPLETED`                                                    |
| 18   | Handling Editor submits recommendation            | immutable round 1 recommendation; `EDITORIAL_DECISION_PENDING`; editor notified                                        |
| 19   | Editor issues Major Revision                      | immutable decision/revision request; `MAJOR_REVISION`; selected comments delivered to Author                           |
| 20   | Author receives permitted comments                | no Reviewer identity/confidential comments; notification/communication/email state visible                             |
| 21   | Author uploads revised manuscript                 | new safe clean/marked files associated with v2 draft, v1 unchanged                                                     |
| 22   | Author uploads response-to-reviewers file         | private response file linked to revision request/v2                                                                    |
| 23   | Editor starts Review Round 2                      | v2 locked/submitted; round 2 unique; `RE_REVIEW`; prior round preserved                                                |
| 24   | Reviewers submit round 2 reports                  | assignments/reports reference v2 and round 2; round 1 immutable                                                        |
| 25   | Handling Editor submits another recommendation    | recommendation references round 2 and v2; editor task/event                                                            |
| 26   | Editor accepts                                    | accepted decision references v2/round 2; `ACCEPTED`; production notified                                               |
| 27   | Manuscript enters production                      | `ProductionRecord`; `IN_PRODUCTION`; accepted v2 is production source                                                  |
| 28   | Production Editor uploads proof                   | proof cycle/file/hash; `PROOF_SENT_TO_AUTHOR`; Author notified                                                         |
| 29   | Author approves proof                             | corresponding Author's immutable approval for exact proof hash; `PROOF_APPROVED`                                       |
| 30   | Production Editor enters DOI/publication metadata | canonical DOI target, issue/pages or article number, license/copyright/dates; validation passes                        |
| 31   | Article is published as open-access HTML          | immutable publication snapshot/release; `PUBLISHED`; public canonical route without login                              |
| 32   | Final PDF is downloadable                         | released public PDF tied to same v2/proof-approved release; secure headers/hash                                        |
| 33   | Public metadata is indexing-ready                 | citation tags, JSON-LD, sitemap entry, DOI/Crossref state, authors/ORCID/affiliations/references/license match release |

At every step, the test must assert:

- exact manuscript, round, assignment, production, proof, and publication status where applicable;
- allowed and denied active roles through direct API calls, not only visible controls;
- Author ownership, journal scope, Handling Editor assignment, and Reviewer assignment state;
- strict double-blind metadata/file/comment access in both JSON and signed downloads;
- primary database records, status history, immutable snapshots/hashes, notification, communication, email-attempt state, and audit context;
- current version and review round with all prior versions/rounds unchanged;
- public visibility only after the publication transaction, with private files always denied.

Failure injection variants must repeat relevant steps with SMTP down, a declined/expired Reviewer, stale active role, deactivated account, duplicate action replay, failed file scan, invalid transition, and Crossref failure. Workflow state must remain truthful and recoverable.

## 29. Ordered Implementation Plan

### Phase 2 - Submission Through Completed Review Reports

**Exact scope**

Author submission -> screening -> Handling Editor assignment -> Reviewer matching/invitation/replacement -> accepted-only strict double-blind access -> structured round 1 reports -> `REVIEWS_COMPLETED`. Do not add decisions, revisions, production, or public publication in this phase except contracts needed to avoid redesign.

**Dependencies and order**

1. Active-role-only backend authorization and policy context.
2. Central workflow action/transition registry with atomic history/audit/outbox.
3. Real file upload/finalize/scan/anonymity approval pipeline.
4. Typed submission metadata/declarations and immutable v1 submission.
5. Formal screening record/action.
6. Handling Editor assignment/replacement.
7. Review round 1 plus Reviewer matching/invite/respond/replace/expire.
8. Accepted-assignment file access.
9. Versioned review form/report draft/final/lock and completion evaluator.
10. Connected notifications/communications/email attempts for every Phase 2 event.

**Likely files/modules**

- Modify `packages/shared/src/permissions.ts`, `workflow.ts`, and schemas/tests.
- Modify `packages/database/prisma/schema.prisma` and create reviewed migrations only in Phase 2.
- Modify `apps/api/src/common/rbac.guard.ts`, auth, manuscripts, reviewers, reviewer-assignments, operations files/screening/reports, communications, audit, and `app.module.ts`.
- Add API workflow, files, editorial-screening, editor-assignments, review-rounds, review-reports, notifications modules and DTO/policy tests.
- Modify `apps/web/lib/auth.tsx`, `workspaces.ts`, `api-client.ts`, `app-shell.tsx`, `submission-wizard.tsx`, and manuscript/editor/HE/Reviewer routes.

**Database work**

Add the minimum reviewed models/enums/fields for screening, round 1, file processing/anonymity, active-role audit context, typed recommendations, notification/outbox, and assignment constraints. Backfill current v1/assignment records conservatively; leave ambiguous rows flagged.

**Backend work**

Replace generic status patch usage for Phase 2 edges with command methods. Use role-specific DTOs and one file policy. Generate all history/audit/outbox rows transactionally. Ensure Reviewer downloads require accepted current-round assignment and approved sanitized files.

**Frontend work**

Build structured/resumable Author submission, real categorized uploads, editor screening/assignment, HE Reviewer search/invite/replace monitor, Reviewer invitation/file/report views, and connected notification indicators. Repair login redirect and active-role semantics first.

**Tests**

Unit transition/policy/file projection tests; migration/backfill tests; API role/resource/action tests; S3 upload/download tests; Playwright steps 1-17; SMTP/Redis failure and idempotency tests; existing RBAC/dashboard regression suite.

**Completion criteria**

- One Author can execute steps 1-7 with real safe files and resume a draft.
- Editor and HE execute steps 8-11; Reviewer decline/replacement and two accepted Reviewers are proven.
- Reviewers see no identity/title page and submit locked structured reports.
- System reaches `REVIEWS_COMPLETED` only from round completion rules.
- Every action has history, notification, communication/email attempt where configured, and complete audit context.
- All unauthorized direct API/file requests fail.

**Risks**

Legacy metadata-only files, identity-bearing snapshots, permission-union compatibility, ambiguous statuses, object storage/scanner availability, queue idempotency, and migration of seeded assignments without rounds.

**Required approval evidence**

Schema/migration review and rehearsal, role/transition/file matrices implemented as tests, full command output, API/web build output, security redaction fixtures, database records from one clean end-to-end run, and screenshots/traces for every Phase 2 role. No Phase 3 work begins until the connected chain passes.

### Phase 3 - Recommendation Through Open Publication

**Exact scope**

Handling Editor recommendation -> editorial decision -> Author revision -> multiple rounds -> acceptance -> production/copyediting -> repeatable proof cycle -> Author proof approval -> immutable open-access HTML/PDF publication -> DOI/Crossref readiness and deposit tracking.

**Dependencies and order**

1. Stable Phase 2 active-role, transition, event, file, version, and round foundations.
2. First-class recommendation and decision snapshots.
3. Revision v2+ and response files.
4. Round 2+ orchestration with prior/new Reviewers.
5. Acceptance handoff and ProductionRecord normalization.
6. Proof cycles and corresponding-Author response.
7. Publication metadata/snapshot, full text/references/final PDF and public APIs/routes.
8. DOI canonical record, Crossref generator/deposit/retry, citation metadata/sitemap/policies.
9. Correction/retraction relation foundation before declaring publication complete.

**Likely files/modules**

- Modify shared decisions/workflow/publication schemas and Prisma schema/migrations.
- Modify decisions, manuscripts, files, review-rounds, communications/audit/notifications.
- Add recommendations, revisions, production, publication, DOI/Crossref backend modules.
- Add Author revision/proof pages; editor recommendation/decision/round pages; Production Editor copyedit/proof/metadata/release pages; public journal/volume/issue/article/search/policy routes.
- Add Next metadata generation, `sitemap.ts`, `robots.ts`, citation download, and public file handlers.

**Database work**

Add recommendation, proof, publication snapshot/author/affiliation/full-text/reference, DOI/deposit/relation models; canonicalize duplicate DOI fields; link final publication to exact version/files; add immutable and uniqueness constraints after backfill.

**Backend work**

Implement steps 18-33 as workflow actions. Separate confidential and Author-facing projections. Validate every publication release and Crossref payload against the immutable snapshot. Keep deposit failure independent from truthful publication/registration states according to journal policy.

**Frontend work**

Complete recommendation/decision/revision/round/production/proof workflows and accessible public journal. Article HTML and PDF metadata must be visibly consistent. Show DOI as registered only after confirmed deposit status.

**Tests**

Unit/publication validator/Crossref snapshot tests; API role/round/version/proof/release tests; public metadata and accessibility tests; Playwright steps 18-33; Crossref mock success/failure/retry; correction/retraction and immutable-release tests.

**Completion criteria**

The full 33-step scenario passes. Previous versions, rounds, reports, recommendations, and decisions remain immutable. Corresponding Author approves the exact proof. A no-cookie user reads HTML and downloads the matching PDF. Citation/JSON-LD/Crossref metadata agree, DOI target is the landing page, and failure states are not presented as success.

**Risks**

Historical DOI conflicts, HTML/PDF divergence, unsafe rich HTML, rights/license ambiguity, Crossref schema/API changes, public privacy exposure, proof concurrency, and correction/retraction permanence.

**Required approval evidence**

Publication metadata checklist, Crossref schema validation and stored mock responses, canonical URL/DOI resolution proof, HTML/PDF hash/version linkage, public accessibility/security report, end-to-end traces, builds/tests, and editorial policy sign-off.

### Phase 4 - Security, Stabilization, and Final Validation

**Exact scope**

Security and privacy testing -> complete permission/state-machine testing -> full end-to-end/failure testing -> performance/reliability/accessibility stabilization -> operational and editorial documentation -> production-readiness validation. Feature additions are limited to defects revealed by validation.

**Dependencies and order**

1. Freeze Phase 3 workflow/data contracts.
2. Run complete role/action/resource matrix and double-blind threat tests.
3. Run transition property/table tests and 33-step E2E with failure variants.
4. Load, queue, storage, backup/restore, migration, and observability exercises.
5. Accessibility, SEO/indexing, public metadata, and Crossref validation.
6. Documentation, runbooks, incident/rollback procedures, final sign-off.

**Likely files**

Primarily tests under `apps/api/src/**/*.spec.ts`, `apps/api/test`, `apps/web/**/*.test.tsx`, `apps/web/e2e`; CI workflow; security/operations/publication documentation; targeted application fixes only where tests expose a defect.

**Database/backend/frontend work**

Rehearse forward migrations and backup/restore, validate constraints/indexes/query plans, establish audit/outbox retention and recovery, harden rate limits/headers/log redaction, add monitoring/alerts, optimize public/editorial queries, and fix accessibility/usability defects. Do not weaken authorization or tests to meet deadlines.

**Tests**

All unit/integration/authorization/Playwright suites; mutation/fuzz authorization; file abuse; concurrency/idempotency; SMTP/Redis/S3/PostgreSQL/worker failure and recovery; load/soak; backup/restore; migration rehearsal; accessibility; citation/sitemap/robots/Crossref; correction/retraction permanence.

**Completion criteria**

Zero known critical/high security defects, no role/action matrix gaps, no invalid transition path, no double-blind identity leak, recoverable asynchronous failures, successful clean deployment/migration/seed/build, passing full scenario and regression suite, and approved editorial/production/publication runbooks.

**Risks**

Environment parity, external service outages, large-file/load behavior, old-data migration anomalies, audit/storage growth, privacy retention obligations, and operational ownership.

**Required approval evidence**

Final CI logs and test counts, penetration/threat-model findings and closures, performance/error budgets, restore drill, migration report, accessibility report, indexing/Crossref validation, observability screenshots, signed role/status matrices, and a release/rollback decision record.

---

## Phase 1 Conclusion

Phase 1 is complete as an architecture audit only. The repository contains strong authentication/RBAC workspace and workflow-data foundations, but it must be integrated through an active-role policy, action-based state machine, real secure files, rounds, immutable workflow records, event delivery, and a publication snapshot. Phase 2 should begin only after this report and its matrices are reviewed; this audit does not implement any Phase 2 application, dependency, migration, or database change.
