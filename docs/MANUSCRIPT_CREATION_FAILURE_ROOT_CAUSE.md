# Manuscript Creation Failure Root Cause

## Exact Symptom

Authenticated users could open the submission page, but clicking **Save draft** did not create any network request or persisted database record. Clicking the final submission button displayed a local browser alert instead of calling the backend.

## Exact Failing Request

Frontend route: `/manuscripts/new`

Observed frontend behavior:

- `Save draft` rendered as `type="button"` without an `onClick` handler.
- `Submit manuscript` executed `window.alert("Submission validated.")`.
- Browser network request: none for Save draft or Submit manuscript.

Direct API reproduction before repair:

- URL: `POST http://localhost:3001/api/manuscripts`
- Authorization: `Bearer <author access token>`
- Content-Type: `application/json`
- Request body:

```json
{
  "journalId": "998c9497-4dd0-4349-a581-4f330fe26f9f",
  "articleTypeId": "26182379-99fc-43fb-8d37-b76c92691ca4",
  "title": "Draft Manuscript Persistence Test",
  "abstract": "This is a concise draft abstract used to reproduce the failure.",
  "keywords": ["draft", "economics"],
  "jelClassifications": ["C10"]
}
```

Response before repair:

```json
{
  "message": [
    "property jelClassifications should not exist",
    "abstract must be longer than or equal to 100 characters",
    "ethicalDeclarations must be a string",
    "conflictOfInterest must be a string",
    "dataAvailability must be a string",
    "authors must contain at least 1 elements"
  ],
  "error": "Bad Request",
  "statusCode": 400
}
```

## Root Cause

The workflow was split in the wrong place:

- The frontend submission wizard was disconnected from the centralized API client.
- The backend `POST /api/manuscripts` endpoint was implemented as immediate final submission and required final-submission fields, so it could not accept a normal draft payload.
- The DTO used `jelCodes`, while the frontend and product language used `jelClassifications`.
- `GET /api/journals` required settings-management permissions, preventing authors from loading real journal/article-type options.
- Manuscript IDs used `count + 1` without a transaction lock.
- There were no dedicated `PATCH /api/manuscripts/:id` or `POST /api/manuscripts/:id/submit` endpoints.

## Affected Files

- `apps/web/components/submission-wizard.tsx`
- `apps/api/src/modules/manuscripts/dto.ts`
- `apps/api/src/modules/manuscripts/manuscripts.controller.ts`
- `apps/api/src/modules/manuscripts/manuscripts.service.ts`
- `apps/api/src/modules/journals/journals.controller.ts`

## Corrective Implementation

- Connected the wizard to `authFetch`.
- Added draft DTO and update DTO.
- Reworked `POST /api/manuscripts` to create a persisted DRAFT.
- Added `PATCH /api/manuscripts/:id`.
- Added `POST /api/manuscripts/:id/submit`.
- Added PostgreSQL advisory transaction locking around manuscript ID generation.
- Added transaction-scoped status history and audit rows.
- Added final-submission validation and communication-log creation.
- Allowed authors with `journals.view` to retrieve active journal/article type options.

## Verification Result

Verified locally against PostgreSQL:

- Draft created: `26-JEA-0002`
- Version created: `26-JEA-0002-001`
- Status after draft: `DRAFT`
- Status after final submission: `SUBMITTED`
- Submitted version locked: yes
- Authors linked: 2
- File metadata linked: 1
- Communication logs: 1
- Audit actions: `manuscript.draft_create`, `manuscript.draft_update`, `manuscript.submit`
