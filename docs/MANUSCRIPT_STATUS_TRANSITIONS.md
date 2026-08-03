# Manuscript Status Transitions

## Phase 2 Mapping

| Phase 2 concept          | Persisted status                     |
| ------------------------ | ------------------------------------ |
| Draft                    | `DRAFT`                              |
| Submitted                | `SUBMITTED`                          |
| Initial screening        | `ADMINISTRATIVE_CHECK`               |
| Returned for correction  | `RETURNED_FOR_TECHNICAL_CORRECTIONS` |
| Desk rejected            | `DESK_REJECTED`                      |
| Awaiting Handling Editor | `AWAITING_EDITOR_ASSIGNMENT`         |
| Handling Editor assigned | `EDITOR_ASSIGNED`                    |
| Reviewer selection       | `REVIEWER_SELECTION`                 |
| Reviewers invited        | `REVIEWERS_INVITED`                  |
| Under review             | `UNDER_REVIEW`                       |
| Reviews completed        | `REVIEWS_COMPLETED`                  |

## Authoritative Actions

| Action                       | From                         | To                     | Active role              | Required evidence                                                                |
| ---------------------------- | ---------------------------- | ---------------------- | ------------------------ | -------------------------------------------------------------------------------- |
| `SUBMIT_MANUSCRIPT`          | `DRAFT`, returned correction | `SUBMITTED`            | Author                   | Metadata, Authors, declarations, confirmations, anonymous manuscript, title page |
| `START_SCREENING`            | `SUBMITTED`                  | `ADMINISTRATIVE_CHECK` | Managing Editor, EIC     | Current immutable version                                                        |
| `RETURN_FOR_CORRECTION`      | `ADMINISTRATIVE_CHECK`       | returned correction    | Managing Editor, EIC     | Screening record and message; creates next draft version                         |
| `DESK_REJECT`                | `ADMINISTRATIVE_CHECK`       | `DESK_REJECTED`        | Managing Editor, EIC     | Screening record and message                                                     |
| `PROCEED_TO_HANDLING_EDITOR` | `ADMINISTRATIVE_CHECK`       | awaiting assignment    | Managing Editor, EIC     | All screening checks and approved anonymous file                                 |
| `ASSIGN_HANDLING_EDITOR`     | awaiting assignment          | `EDITOR_ASSIGNED`      | Managing Editor, EIC     | Active eligible Handling Editor assignment                                       |
| `BEGIN_REVIEWER_SELECTION`   | `EDITOR_ASSIGNED`            | `REVIEWER_SELECTION`   | Assigned Handling Editor | Review round for current version                                                 |
| `SEND_REVIEWER_INVITATIONS`  | `REVIEWER_SELECTION`         | `REVIEWERS_INVITED`    | Assigned Handling Editor | Required number of active invitations                                            |
| `START_REVIEW`               | `REVIEWERS_INVITED`          | `UNDER_REVIEW`         | Accepting Reviewer       | Required accepted assignments and confidentiality agreements                     |
| `COMPLETE_REVIEWS`           | `UNDER_REVIEW`               | `REVIEWS_COMPLETED`    | Submitting Reviewer      | Required final, submitted, locked reports                                        |

All actions write `ManuscriptStatusHistory` and a workflow audit event in the
same transaction as the status update. Direct arbitrary status mutation is
rejected. Feature services create prerequisite records first and call the
transition service inside that transaction.

## Terminal Phase 2 Boundary

`REVIEWS_COMPLETED` is the final Phase 2 status. Handling Editor recommendation,
editorial decision, revision, acceptance, and all production transitions are
intentionally outside this implementation.
