BEGIN;
-- Legacy applications retain NULL: their journal must be verified explicitly.
ALTER TABLE "reviewer_applications" ADD COLUMN "journalId" UUID;
ALTER TABLE "reviewer_applications" ADD CONSTRAINT "reviewer_applications_journalId_fkey"
  FOREIGN KEY ("journalId") REFERENCES "journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "reviewer_applications_journalId_status_submittedAt_idx"
  ON "reviewer_applications"("journalId", "status", "submittedAt");
-- Revoke sessions so cached global Reviewer workspaces cannot remain active.
UPDATE "user_sessions" SET "revokedAt" = CURRENT_TIMESTAMP
 WHERE "revokedAt" IS NULL AND "userId" IN (
   SELECT ur."userId" FROM "user_roles" ur JOIN "roles" r ON r."id" = ur."roleId"
   WHERE ur."journalId" IS NULL AND ur."active" = true AND r."key" = 'REVIEWER'
 );
-- Global Reviewer assignments do not establish approval by any journal.
-- Keep their rows and review history; require a verified journal approval to reactivate access.
UPDATE "user_roles" SET "active" = false, "primary" = false
 WHERE "journalId" IS NULL AND "roleId" IN (SELECT "id" FROM "roles" WHERE "key" = 'REVIEWER');
COMMIT;
