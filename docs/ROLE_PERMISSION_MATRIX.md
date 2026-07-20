# Role Permission Matrix

Source of truth in code: `packages/shared/src/permissions.ts`.

| Role                   | Intended permissions                                                                                                           | Current enforcement status | Remaining risk                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| System Administrator   | All permissions                                                                                                                | PARTIAL                    | Broad permission exists, but admin UI and role-management tests are incomplete.                                               |
| Editor-in-Chief        | Read all manuscripts, assign editors, read reviews, create/approve decisions, send communications, read reports/audit          | PARTIAL                    | Resource-level checks need broader tests.                                                                                     |
| Managing Editor        | Read all manuscripts, screen, assign editors, manage/invite reviewers, read reviews, create decisions, communications, reports | PARTIAL                    | Screening is stored in audit JSON only and dashboard is static.                                                               |
| Handling Editor        | Read assigned manuscripts, invite reviewers, read reviews, create decisions, send communications                               | PARTIAL                    | Assignment-scoped manuscript access is not consistently enforced across all endpoints.                                        |
| Section Editor         | Read assigned manuscripts, read reviews, create decisions                                                                      | PARTIAL                    | Requires assignment-scoped API tests.                                                                                         |
| Editorial Board Member | Read assigned manuscripts and reviews                                                                                          | PARTIAL                    | No dedicated frontend or board workload checks.                                                                               |
| Reviewer               | Read assigned blinded manuscripts, submit reviews                                                                              | PARTIAL                    | Invitation token and reviewer ownership checks need hardening.                                                                |
| Author                 | Submit manuscripts and read own manuscripts                                                                                    | PARTIAL                    | Author manuscript detail is now redacted for reviewer identity and editor-only communications. Draft/resume still incomplete. |
| Production Editor      | Read all manuscripts, manage production, send communications                                                                   | PARTIAL                    | Production workflow still incomplete and must not modify peer-review data.                                                    |
| Read-only Auditor      | Read all manuscripts, audit logs, reports                                                                                      | PARTIAL                    | Mutation blocking needs regression tests for every write route.                                                               |

## Required Permission Tests

- Authors cannot access manuscripts created by other authors.
- Authors do not receive `reviewerAssignments`, reviewer emails, confidential reviewer comments, or editor-only communication logs.
- Reviewers cannot access unassigned manuscripts or other reviewers' reports.
- Handling editors can access only assigned manuscripts unless granted broader permissions.
- Production editors cannot mutate peer-review records.
- Read-only auditors cannot perform writes.
- Administrators can manage users, roles, permissions, and settings.
