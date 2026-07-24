# Manuscript Submission Workflow

## Draft Creation

Endpoint: `POST /api/manuscripts`

Required draft fields:

- `journalId`
- `articleTypeId`
- `title`

Optional draft fields:

- `shortTitle`
- `abstract`
- `keywords`
- `jelClassifications`

Behavior:

- Authenticates the user.
- Requires `manuscripts.create`.
- Confirms active journal and article type.
- Confirms journal membership.
- Generates a manuscript ID inside a PostgreSQL advisory-locked transaction.
- Creates manuscript, version 1, submitting author relation, status history, and audit log in one transaction.
- Returns HTTP 201 with manuscript, current version, authors, and history.

## Draft Update

Endpoint: `PATCH /api/manuscripts/:id`

Allowed only for `DRAFT` or `RETURNED_FOR_TECHNICAL_CORRECTIONS`.

Updates:

- Metadata
- Keywords
- JEL classifications
- Ordered authors
- File metadata
- Cover letter and declarations

Submitted manuscripts cannot be edited through this endpoint.

## Final Submission

Endpoint: `POST /api/manuscripts/:id/submit`

Final validation requires:

- Title of at least 10 characters
- Abstract of at least 100 characters
- Current manuscript version
- Exactly one corresponding author
- Sequential author order
- At least one original/revised/anonymous manuscript file metadata row
- Ethical declarations
- Conflict-of-interest statement
- Data-availability statement

On success:

- Status changes from `DRAFT` to `SUBMITTED`.
- `submissionDate` is populated.
- Current version status becomes `SUBMITTED`.
- Current version is locked.
- Status history is recorded.
- Audit log is recorded.
- Submission acknowledgement is written to the communication log.
