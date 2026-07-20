# Revision Workflow

Revision requests are represented by `RevisionRequest` and created from major/minor revision decisions in `DecisionsService`.

Current implementation:

- Major and minor revision decisions create a revision request.
- Decision status updates are transactional with decision creation.
- Revision due dates can be stored.

Remaining implementation work:

- Author revision submission endpoint and UI.
- Immutable creation of version 2+ records.
- Required revised files and response letter handling.
- Reminder rules for revision deadlines.
- Tests for second-round review and version immutability.
