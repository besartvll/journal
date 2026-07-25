# Commit 92729aa Security Audit

## Resolved Critical and High findings

| Severity | Finding                                                                  | Resolution                                                                                                                     |
| -------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Critical | JWT permission claims remained valid after role removal                  | The global guard now loads the live session, user, active roles, and role permissions on every request                         |
| Critical | Reviewer could respond to another reviewer's invitation by ID            | Response lookup now requires `reviewer.userId` to match the authenticated user                                                 |
| Critical | Review reports accepted client-controlled assignment/version IDs         | Save and submit require an active assignment owned by the authenticated reviewer                                               |
| High     | Submitted reviews could be edited or duplicated                          | Submitted reports are locked; draft saves update the existing report transactionally                                           |
| High     | Reviewer manuscript reads could reveal authors in double-blind review    | Author, peer-reviewer, communication, decision, and actor identity fields are redacted                                         |
| High     | Author permission could invoke the generic status transition endpoint    | Draft-update permission was removed from status changes; editor/decision/production permission and resource scope are required |
| High     | Production APIs returned all records and accepted ineligible manuscripts | Queries enforce journal scope and accepted/production statuses                                                                 |
| High     | Signed file URLs trusted a file ID without manuscript access checks      | Downloads require manuscript access and role-appropriate file visibility                                                       |
| High     | Communication history used broad list queries                            | Reads enforce author, editor-assignment, journal, or production scope                                                          |
| High     | Final decision creation trusted manuscript/version IDs                   | Decisions require approval, matching version, journal scope, editor authority, and eligible status                             |
| High     | Workspace selection was trusted from client state                        | The backend validates assignment and persists the selected role on the live session                                            |
| High     | Deactivated users could use an unexpired access token                    | Every guarded request verifies user and session status in PostgreSQL                                                           |
| High     | Refresh could rotate a session for a deactivated account                 | Refresh validates session ownership, expiry, revocation, and account state                                                     |
| High     | Display labels were authorization identifiers                            | Stable role keys now drive routing, seeding, sessions, and workspace validation                                                |

## Authorization model

Frontend visibility is advisory only. NestJS remains authoritative through the global authentication/permission guard and resource checks in manuscript, reviewer, review-report, dashboard, and production code.

The guard returns:

- `401` for missing, invalid, expired, revoked, or inactive sessions.
- `403` when authenticated users lack a required permission.
- `404` for scoped manuscript/reviewer/production resources where existence should be hidden.

## Remaining noncritical limitations

- The access token remains in React memory and therefore depends on refresh after a full page load. This avoids persistent browser token storage.
- Next.js middleware can verify only refresh-cookie presence; definitive role and permission checks occur after session restoration and on every API request.
- Manuscript binary upload storage remains metadata-only in the current local workflow; signed download authorization is covered at the controller level and should be retested against object storage when binary upload is completed.
- Browser automation covers all role logins, redirects, menus, refresh restoration, logout, and protected routes; detailed action journeys remain a follow-up.
