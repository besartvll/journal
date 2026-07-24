# Manuscript API

## `POST /api/manuscripts`

Creates a draft.

```json
{
  "journalId": "uuid",
  "articleTypeId": "uuid",
  "title": "Manuscript title",
  "abstract": "Optional draft abstract",
  "keywords": ["economics"],
  "jelClassifications": ["C10"]
}
```

## `GET /api/manuscripts/:id`

Returns a manuscript to authorized users with current version, ordered authors, decisions, communications, reviewer assignments, and status history.

## `PATCH /api/manuscripts/:id`

Updates editable draft fields.

```json
{
  "title": "Updated title",
  "abstract": "Long abstract...",
  "keywords": ["trade", "growth"],
  "jelClassifications": ["C10"],
  "authors": [
    {
      "firstName": "Arta",
      "lastName": "Krasniqi",
      "email": "author@example.org",
      "institution": "University of Pristina",
      "country": "Kosovo",
      "authorOrder": 1,
      "role": "Corresponding Author",
      "isCorresponding": true
    }
  ],
  "files": [
    {
      "originalFilename": "manuscript.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 1024,
      "category": "ORIGINAL_MANUSCRIPT"
    }
  ],
  "ethicalDeclarations": "No approval required.",
  "conflictOfInterest": "None.",
  "dataAvailability": "Available on request."
}
```

## `POST /api/manuscripts/:id/submit`

Submits a complete draft and locks the current version.
