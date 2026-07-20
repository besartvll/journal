-- Apply after the first Prisma-generated migration.
-- These PostgreSQL constraints cover rules Prisma cannot express directly.

CREATE UNIQUE INDEX IF NOT EXISTS manuscript_one_corresponding_author
  ON manuscript_authors ("manuscriptId")
  WHERE "isCorresponding" = true;

CREATE UNIQUE INDEX IF NOT EXISTS reviewer_one_active_assignment_per_version
  ON reviewer_assignments ("versionId", "reviewerId")
  WHERE active = true AND status NOT IN ('DECLINED', 'CANCELLED', 'COMPLETED');

CREATE INDEX IF NOT EXISTS manuscript_search_idx
  ON manuscripts USING gin (
    to_tsvector('english', coalesce("manuscriptId", '') || ' ' || coalesce(title, '') || ' ' || coalesce(abstract, ''))
  );

CREATE INDEX IF NOT EXISTS author_search_idx
  ON authors USING gin (
    to_tsvector('english', coalesce("fullName", '') || ' ' || coalesce(email, '') || ' ' || coalesce(orcid, ''))
  );
