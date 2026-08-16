CREATE TABLE "password_reset_tokens" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "purpose" TEXT NOT NULL DEFAULT 'PASSWORD_RESET',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "manuscript_authors"
  ADD COLUMN "firstNameSnapshot" TEXT,
  ADD COLUMN "lastNameSnapshot" TEXT,
  ADD COLUMN "emailSnapshot" TEXT,
  ADD COLUMN "orcidSnapshot" TEXT,
  ADD COLUMN "institutionSnapshot" TEXT,
  ADD COLUMN "countrySnapshot" TEXT;

UPDATE "manuscript_authors" manuscript_author
SET
  "firstNameSnapshot" = author."firstName",
  "lastNameSnapshot" = author."lastName",
  "emailSnapshot" = author."email",
  "orcidSnapshot" = author."orcid",
  "institutionSnapshot" = COALESCE(manuscript_author."affiliation", author."institution"),
  "countrySnapshot" = author."country"
FROM "authors" author
WHERE author."id" = manuscript_author."authorId";

ALTER TABLE "audit_logs" ADD COLUMN "journalId" UUID;

UPDATE "audit_logs" audit
SET "journalId" = manuscript."journalId"
FROM "manuscripts" manuscript
WHERE manuscript."id" = audit."manuscriptId";

UPDATE "audit_logs"
SET "journalId" = "entityId"::UUID
WHERE "journalId" IS NULL
  AND "entityType" = 'Journal'
  AND "entityId" ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';

WITH ranked AS (
  SELECT "id",
         ROW_NUMBER() OVER (
           PARTITION BY "userId", "roleId"
           ORDER BY "primary" DESC, "active" DESC, "createdAt", "id"
         ) AS row_number
  FROM "user_roles"
  WHERE "journalId" IS NULL
)
DELETE FROM "user_roles"
WHERE "id" IN (SELECT "id" FROM ranked WHERE row_number > 1);

WITH ranked AS (
  SELECT "id",
         ROW_NUMBER() OVER (
           PARTITION BY "manuscriptId"
           ORDER BY "assignedAt" DESC, "id" DESC
         ) AS row_number
  FROM "editor_assignments"
  WHERE "active" = true AND "assignmentRole" = 'HANDLING_EDITOR'
)
UPDATE "editor_assignments"
SET "active" = false, "endedAt" = COALESCE("endedAt", CURRENT_TIMESTAMP)
WHERE "id" IN (SELECT "id" FROM ranked WHERE row_number > 1);

CREATE UNIQUE INDEX "password_reset_tokens_tokenHash_key"
  ON "password_reset_tokens"("tokenHash");
CREATE INDEX "password_reset_tokens_userId_purpose_usedAt_expiresAt_idx"
  ON "password_reset_tokens"("userId", "purpose", "usedAt", "expiresAt");
CREATE UNIQUE INDEX "user_roles_one_global_role"
  ON "user_roles"("userId", "roleId") WHERE "journalId" IS NULL;
CREATE UNIQUE INDEX "review_reports_one_final_per_assignment"
  ON "review_reports"("assignmentId")
  WHERE "draft" = false AND "submittedAt" IS NOT NULL;
CREATE UNIQUE INDEX "editor_assignments_one_active_handling_editor"
  ON "editor_assignments"("manuscriptId")
  WHERE "active" = true AND "assignmentRole" = 'HANDLING_EDITOR';
CREATE INDEX "audit_logs_journalId_createdAt_idx"
  ON "audit_logs"("journalId", "createdAt");

ALTER TABLE "password_reset_tokens"
  ADD CONSTRAINT "password_reset_tokens_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "audit_logs"
  ADD CONSTRAINT "audit_logs_journalId_fkey"
  FOREIGN KEY ("journalId") REFERENCES "journals"("id") ON DELETE SET NULL ON UPDATE CASCADE;
