# Database Schema

The schema lives at `packages/database/prisma/schema.prisma`.

Implemented entity groups:

- Journals and settings.
- Users, roles, permissions, sessions.
- Authors and manuscript authors.
- Manuscripts, versions, files, keywords, JEL codes, status history.
- Editorial board and editor assignments.
- Reviewers, reviewer JEL codes, assignments, forms, reports, answers.
- Revision requests and editorial decisions.
- Communication logs, templates, email queue.
- Reminder rules and executions.
- Production records, volumes, issues, published articles.
- Audit logs and system settings.

Key gaps:

- No checked-in Prisma migrations directory.
- Count-based identifier generation is not concurrency safe.
- Exactly one corresponding author needs a partial unique index/manual migration.
- Some derived metrics are stored manually.
- Audit immutability is not enforced at database level.
