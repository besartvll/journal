# ILIRIAS platform audit — 1 November 2026

## Scope, baseline and data boundaries

Audited the current working version, not just the request or previous completion
reports. Starting branch: `main`; HEAD: `d389155`; remote:
`https://github.com/fidqer/Journal-Management-System.git`. Work branch:
`audit/ilirias-platform-20261101`. No AGENTS.md was found in the repository or its
parent search. README, package scripts, CI, Prisma schema/migrations, Compose,
authentication, authorization, editorial/production services, queues, integration
workers, UI and existing tests were inspected.

The starting tree already contained substantial related work: account-status and
security emails, journal-scoped reviewer applications, navigation labels, branding
delivery, ORCID/Crossref integration code and migrations. These were preserved,
reviewed and tested as the requested current platform. The branch includes the
related source and dependencies needed for a coherent build; the fixes below
distinguish new audit work. Existing backups, zip archives, environment files,
local logs, scratch lists and data were excluded. No reset, clean, force push or
existing-database seed was used.

Initially observed installed versions: Node 24.19.0, Next 15.5.20, Nest core 10.4.22,
Prisma/client 7.9.1, BullMQ 5.80.9; React 19 and TypeScript 5.7 are used by the
workspace. Dockerfiles use Node 20 Alpine; Compose uses PostgreSQL 16, Redis 7,
MinIO and Mailpit. No major direct dependency upgrade was introduced by this audit.

Initial checks:

| Check                                | Initial result                                                                                                                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit tests                           | 64 suites / 441 tests passed: API 376, web 36, shared 29                                                                                                                                          |
| Full build                           | Passed, including Next production type checks/prerendering                                                                                                                                        |
| Lint                                 | Failed: 6 errors, 100 warnings, including local backup copies                                                                                                                                     |
| PowerShell `npm` invocation          | `npm.ps1` blocked by machine execution policy; used `npm.cmd`                                                                                                                                     |
| Existing PostgreSQL                  | Read-only inspection: 37 completed migrations; no unfinished migration                                                                                                                            |
| Existing API integration credentials | Presence-only inspection: Crossref test/production credentials and ORCID encryption key absent; values were not printed                                                                           |
| Existing browser suite               | First run: 4 passed / 21 failed; stale workspace routes, selectors, mock responses and first dev compilation contributed. This was diagnostic, not evidence that 21 product workflows were broken |

All mutations used `compose.audit.yml`: database `ilirias_audit` on port 15433,
Redis 16379, private MinIO bucket `jms-audit` on 19000, Mailpit SMTP 11025/UI
18025, API 13001, web 13000. All 37 migrations deployed successfully to this new
database, followed by its seed. Existing application containers/data were not
rebuilt, restarted, migrated or put into maintenance. Sandbox/production external
credentials were cleared by the test runner. No real recipient or ORCID profile
was used and no production Crossref deposit was enabled.

Audit plan: establish baseline; reproduce authorization/session and Settings
gaps; implement Security/Maintenance; exercise actual HTTP/database/object-store
workflows; repair confirmed failures; run unit, integration, production-browser
and Docker checks; inspect/stage source only; commit, push and create a draft PR.

## Confirmed problems and corrections

1. **Security and Maintenance were placeholder cards.** Added working pages and
   guarded API controllers. Every administrative endpoint requires the active
   `SYSTEM_ADMINISTRATOR` role, in addition to normal session validation. All
   other defined roles are rejected, including users with editorial Settings
   permission. The UI also restricts these pages.
2. **No administrator session controls.** Added paginated active sessions, explicit
   user identity/creation/expiry, single-session and all-user-session revocation,
   confirmation and transactional audit records. Session hashes are never
   selected. Last activity is explicitly reported as untracked; no invented date
   is displayed. Existing access tokens fail immediately after revocation because
   RBAC consults the database session on every request.
3. **Hard-coded login protection and races.** Login policy now persists maximum
   attempts (3–20) and lock duration (1–1440 minutes), and actually governs login.
   Row locking serializes failed attempts; lock and failure audit records commit
   together. After a lock expires, a new failure starts a new window instead of
   immediately renewing the old lock. Administrative unlock clears the same
   counters, requires confirmation and records an audit event. Existing Nest
   request throttling remains enabled.
4. **Concurrent refresh could issue multiple successor sessions.** Refresh now
   atomically claims an unrevoked, unexpired session. Only one competing request
   can issue replacement tokens; old access tokens are then invalid.
5. **Legacy/global journal-role sessions could reach unscoped fallbacks.** RBAC
   rejects global Reviewer assignments and requires a matching active journal
   for journal-scoped roles. Global Registered User retains its technical code
   and own-resource permissions. Role removal invalidates the active workspace;
   session expiry comparisons also reject the exact expiry boundary.
6. **Password UI/backend differed.** The fixed 12-character complexity policy is
   shared by register/reset/change DTOs and frontend checks, with parity tests
   against the actual DTO validators. Password/session policy is displayed,
   rather than offering inert configuration. JWT durations remain environment
   managed: restart affects newly issued tokens/sessions; existing session expiry
   is retained unless explicitly revoked. No secret-editing UI was added.
7. **Security history was unavailable as a dedicated view.** Added bounded
   pagination and action/user filtering for failed login, lock/unlock, password
   changes/reset, session revocation, journal role changes and administrative
   operations. Responses select event identity/timestamps and actor identity,
   excluding arbitrary audit metadata, secrets, reset links and tokens.
8. **No effective maintenance restriction.** Persisted mode/message is enforced
   after authentication/authorization on the API, including direct API calls.
   Exact method/path exceptions retain login, refresh, logout, session/workspace
   recovery, health/status and public platform identity; the active administrator
   can recover normally. Frontend displays a maintenance page and automatically
   restores access after polling. Confirmation and audit are required. This is an
   interactive-traffic restriction: scheduled publication, queues and durable
   integration workers continue; pending jobs are not deleted or recreated.
9. **Health could claim readiness from PostgreSQL alone and Redis TCP alone.**
   Readiness now checks PostgreSQL, an actual Redis command and authenticated
   MinIO bucket access with bounded probes. Administrative diagnostics additionally
   show queue counts/connected workers and observed integration-worker lifecycle
   and durable task counts. Errors are sanitized. Public endpoints return minimal
   status/timestamp. Connected workers are not represented as proof of job
   success. Dashboard health now uses Redis PING and describes its narrower scope.
10. **Scheduled publication was not atomically claimed/audited.** Publication
    claims the scheduled issue state conditionally and commits its audit and
    integration capture in the same transaction. Concurrent/repeated jobs become
    no-ops. The admin retry reuses the existing failed BullMQ job and records
    intent before mutation, with confirmation. No mass deletion is offered.
    Integration retries retain the existing durable/idempotent mechanism and now
    require explicit confirmation. Generic email retry is deliberately not
    offered: uncertain SMTP acknowledgements cannot guarantee no duplicate mail.
11. **Accepted inherited source blocked production.** A real HTTP workflow reached
    acceptance after a metadata-only correction, then production failed because
    all accepted source links were inherited. Production now falls back to
    eligible files explicitly linked to the accepted version, retaining category
    priorities and rejecting inactive/deleted or unrelated files. Unit regression
    and real working-DOCX generation cover this path.
12. **Publication failed at the integration outbox lock.** Real PostgreSQL/Prisma
    returned `Failed to deserialize column of type 'void'` when `$queryRaw` read
    `pg_advisory_xact_lock`. Both integration lock sites now use `$executeRaw`.
    Actual publication commits the article and one outbox task; unit mocks were
    updated to match the behavior. No type checks or integration capture was
    disabled to make publication succeed.
13. **Platform name saved without visible effect.** Added a public allowlisted
    identity response and shared UI provider for authentication/workspace text,
    administrator shell and document title. Save triggers refresh; another login
    loads the stored identity. No generic public Settings response was added.
14. **Anonymous email verification/legal pages were intercepted by middleware.**
    Added verify-email, terms and privacy to public routes. An administrator with
    no journal assignments can now reach System Administration from workspace.
    Journal/role selectors have explicit accessible names. Existing Author label
    deduplication was preserved and exercised in JEA, IMST and a new journal.
15. **Build context could copy secrets/backups.** `.dockerignore` now excludes
    nested `.env` files, backup directories, dumps, archives and test artifacts.
    Git/format/lint exclusions cover generated backup/scratch material, while
    application lint remains enabled. The six initial lint errors were corrected
    in source (control-character handling and CommonJS script imports), not
    suppressed. Related source was formatted to the repository style.
16. **Integration tests described obsolete behavior.** Updated workspace selection,
    one-time verification contract, role-removal rejection, journal-scoped reviewer
    fixtures and initial editorial-review steps. Missing mocked API responses and
    obsolete ORCID selectors were corrected. Mutating API integration tests now
    refuse non-audit database/Mailpit endpoints. Tests retain authorization and
    negative workflow assertions; no suite was disabled or weakened to bypass a
    product failure.
17. **Inherited review download was listed but denied.** A real signed-download
    test exposed a version mismatch: authorization used the original upload
    version instead of the assigned review version. Signed downloads now require
    the file to belong to, or be explicitly inherited into, the accepted
    reviewer's assigned version. Other-version files remain denied; anonymous
    download naming and approval/confidentiality checks remain enforced. The real
    MinIO download is checked against the source SHA-256; negative unit tests
    ensure unlinked history cannot receive a signed URL.
18. **Documented Node minimum was incompatible with installed Prisma.** Matched
    package/lock engine requirements and setup docs to Prisma's locally inspected
    range: Node 20.19+, 22.12+, or 24+.
19. **Production dependency scan reported critical advisories.** Updated Next
    15.5.20 to 15.5.28 and proxy-addr 2.0.7 to 2.0.8 within their existing ranges.
    Applied compatible transitive fixes, including the Prisma CLI/client/PG
    adapter 7.10.1 alignment. Retained Nest common 10.4.22 and raised its minimum
    rather than accepting npm's proposed downgrade to 10.4.15, which reintroduced
    another advisory. No `--force` or major direct upgrade was used.

## Evidence and role matrix

Build/typecheck results establish compilation only. Behavioral evidence comes from:

- `apps/api/src/modules/platform-admin/platform-admin.spec.ts`: real Nest HTTP
  guards and validation with controlled persistence; all defined non-admin roles,
  confirmation, persistence, revoke/access rejection, maintenance and recovery,
  filters, sanitization, bounded checks, failed-login window behavior.
- `refresh-concurrency.spec.ts`, `password-policy.spec.ts`,
  `issue-publication.processor.spec.ts`, `publication-retry.spec.ts`: competing
  requests, actual DTO/password parity, conditional scheduled publication and
  retry safety/audit-before-mutation.
- `apps/api/test/phase2-workflow.e2e-spec.ts`: actual Nest/PostgreSQL/Redis/MinIO
  draft → submission → technical correction/resubmission → screening → editor
  assignment → reviewer invitations/accept/decline/replacement → draft/final
  reports → recommendation → EIC acceptance → source selection/working DOCX →
  copyedited/typeset/proofread uploads → proof → author approval → final approved
  proof → publication. Signed PUTs and checksums are real. Unapproved publication,
  author production access, double review submission and repeat publication are
  refused. Double-blind identity, title-page/identifying-file restrictions and
  snapshots/order are asserted. A real delayed BullMQ job publishes an issue once
  while leaving a draft assigned to that issue unpublished and without an outbox
  task.
- `apps/api/test/rbac.e2e-spec.ts`: actual role dashboards, scope isolation,
  workspace spoofing, read-only Auditor, deactivation and role-removal rejection.
- `apps/web/e2e/platform-audit.spec.ts`: real Chromium + HTTP + PostgreSQL + Mailpit
  registration/verification/reset/change, all-role denials, JEA/IMST/new-journal
  workspace isolation/deduplication, policy save/lock/unlock, concurrent failures
  and refresh, revocation, maintenance/recovery, cross-browser identity/navigation
  persistence/restoration, desktop/mobile captures and page-error checks.
- Existing unit suites cover revision history, reviewer applications/scope,
  confidential reports, production prerequisites, email recipients/template
  previews, after-transaction email dispatch, Crossref submitted-versus-confirmed
  state, durable retry/ordering/deduplication, and ORCID permission checks. Added
  ORCID grant encryption/tamper/revocation tests. These are local/mock evidence,
  not proof of an external sandbox exchange.

| Active role          | Security/Maintenance APIs                            | Relevant behavior/evidence                                                                       |
| -------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| SYSTEM_ADMINISTRATOR | Allowed; validated mutations, confirmation and audit | Session/policy/maintenance HTTP + real browser tests                                             |
| EDITOR_IN_CHIEF      | Refused                                              | Editorial dashboard and actual final acceptance; admin denial tests                              |
| MANAGING_EDITOR      | Refused                                              | Screening/assignment/publication and scoped journal Settings; admin denial tests                 |
| HANDLING_EDITOR      | Refused                                              | Assigned-manuscript review workflow; admin denial tests                                          |
| REVIEWER             | Refused                                              | Assigned double-blind review; cross-journal switch refused; global legacy session refused        |
| AUTHOR               | Refused                                              | Own draft, corrections, submission and author proof approval; spoofed admin/production refused   |
| REGISTERED_USER      | Refused                                              | Technical role retained; one Author option per selected journal; isolated-journal tests          |
| PRODUCTION_EDITOR    | Refused                                              | Accepted source, working document, production uploads/proofs; pre-production access restrictions |
| READ_ONLY_AUDITOR    | Refused                                              | Read-only APIs and cross-journal audit isolation; mutation refused                               |

Final command outcomes and browser totals are recorded after the final validation
pass below. Intermediate test-development failures were repaired and rerun; they
are not counted as passing evidence.

## Final validation

The full workspace production build passed with Next 15.5.28, including type
checking and all 45 pages. Format verification passed. After Prisma alignment,
schema validation, generation of client 7.10.1 and the database/API builds passed;
the actual API suite again passed 23 tests and the production browser suite again
passed all 34 tests (1.1 minutes). The final lockfile is also checked through all
Docker stages with cache-only output; earlier complete tagged images were built
without changing the existing application containers.

| Check                                  | Result                                                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm.cmd test`                         | 70 suites / 480 tests passed: API 415, web 36, shared 29                                                                                         |
| `node scripts/audit-local.mjs api-e2e` | 2 suites / 23 tests passed against isolated PostgreSQL, Redis and MinIO                                                                          |
| `node scripts/audit-local.mjs e2e`     | 34 Playwright tests passed against the isolated production web build; includes selected mocked UI scenarios, distinguished above                 |
| `npm.cmd run lint`                     | 0 errors; 48 existing warnings                                                                                                                   |
| Prisma validation/client generation    | Passed                                                                                                                                           |
| Docker API/web production images       | Both built successfully with the final application source                                                                                        |
| Compose integration overlay validation | Passed with both Compose files                                                                                                                   |
| Service outage/recovery                | Real isolated Redis/MinIO outage returned sanitized unavailable states in 2.04 seconds and readiness HTTP 503; readiness recovered after restart |
| PostgreSQL recovery drill              | Archive inspection, isolated restore and constraint/data queries passed; this does not certify MinIO/configuration recovery                      |

Local test logs/screenshots are intentionally ignored rather than committed as
artifacts containing fixture identities or authentication responses. Reproduction
commands and the fixed isolated runner are committed.

### Dependency security findings

`npm.cmd audit --omit=dev --json` initially reported 26 affected dependency entries:
2 critical, 16 high, 8 moderate. After compatible fixes it reports **18 entries:
0 critical, 9 high, 9 moderate** and intentionally exits 1. This is a registry
dependency scan, not a claim that every advisory was exploited in this app.

Remaining affected entries are Nest common/core/platform-express/config/swagger,
Nest bullmq/bull-shared, body-parser, file-type, js-yaml, lodash, multer, Next,
Nodemailer, nested PostCSS, qs, sharp and Zod. The scanner's recommended direct
migrations include Nest 12, Next 16, Nodemailer 10, sharp 0.35 and Zod 4. Some
transitive entries advertise `fixAvailable: true`, but their parent pins or the
alternative vulnerable Nest downgrade prevent a clean compatible resolution.
The root PostCSS patch does not replace Next's separately pinned nested copy.
Do not interpret the passing functional tests as a clean security scan.

These findings need a separately reviewed framework/dependency migration within
the user's restriction against major upgrades. The full development dependency
scan also remains nonzero; it is not the production-only total above. Docker's
Node 20 installation emits an engine warning for the optional Prisma
`@prisma/streams-local` tool (Node 22+); the schema/client/build commands used here
are verified separately, and no streams service is used by this application.

## Remaining limits and external verification

- Crossref sandbox credentials and an ORCID sandbox Member API client/consenting
  author are still required for real OAuth and deposit-log/profile round trips.
  Local mocks cover HTTP 200 as **submitted**, matching final-log confirmation,
  uncertain upload polling, ordering, retries and encrypted write grants. Local
  DOI allocation is not Crossref registration. No production deposit was made.
- The existing API container lacked the inspected integration credentials/key.
  Its Compose metadata listed the base file while web listed the integration
  overlay. Before a planned deployment, supply server-side sandbox configuration
  and use both Compose files/the documented restart helper. Existing containers
  were intentionally not restarted during this audit.
- A repeated **post-review revision** and every reviewer-application lifecycle
  permutation were not replayed end-to-end in a real browser. Their unit/service
  regression tests are evidence at that level only. The real editorial test
  exercises technical correction/resubmission and one peer-review round through
  publication. Complete those additional acceptance scenarios before claiming
  exhaustive functional certification.
- External delivery, Crossref recovery across a real remote outage, real ORCID
  revocation at the provider, production load and accessibility certification
  remain operational acceptance work. Browser checks here are selected desktop/
  mobile behavior and console/page-error observations, not a formal WCAG audit.
- SMTP automatic retries retain the pre-existing external exactly-once limitation.
  The SENT guard prevents ordinary resends, but a server acceptance followed by a
  lost acknowledgement/database-write failure can still duplicate delivery. No
  unsafe manual generic email retry was introduced.
- Refresh rotation is one-use and fails closed. Reloading again while an initial
  refresh response is still in flight can discard the replacement cookie after
  the server consumed the old token, requiring a fresh login. The persistence
  browser test waits for the protected page to restore before another reload.
  Transparent recovery from an aborted rotation response would require a
  separately designed bounded successor/grace protocol; it is not claimed here.
- Backup status remains unverified in Settings. The isolated PostgreSQL restore
  drill succeeded (12 users, 1 manuscript, 37 migrations, 267 validated constraints
  in that fixture snapshot); MinIO/configuration recovery and a trusted ongoing
  verification registry still require infrastructure work. No backup of real
  application data was needed because no existing-database migration was run.
- Background work continues during maintenance. Operators needing a write freeze
  for upgrades/consistent backups must drain/stop workers separately, preserving
  pending work. See `BACKUP_RESTORE.md`.
- Lint warnings, Next's ESLint-plugin notice and the current pg adapter's
  concurrent-query deprecation warning are documented validation observations;
  no permission, lint/typecheck rule or test was disabled to hide failures.

## Delivery

Review branch: `audit/ilirias-platform-20261101`, targeting `main` in
`fidqer/Journal-Management-System`. The final handoff records the pushed commit
hash and draft pull request URL. Existing unrelated archives and scratch files
remain outside the commit. No merge or production deployment is performed.
