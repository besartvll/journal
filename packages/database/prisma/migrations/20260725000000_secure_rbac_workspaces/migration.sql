ALTER TABLE "roles"
ADD COLUMN "key" TEXT,
ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;

UPDATE "roles"
SET "key" = CASE "name"
  WHEN 'System Administrator' THEN 'SYSTEM_ADMINISTRATOR'
  WHEN 'Editor-in-Chief' THEN 'EDITOR_IN_CHIEF'
  WHEN 'Managing Editor' THEN 'MANAGING_EDITOR'
  WHEN 'Handling Editor' THEN 'HANDLING_EDITOR'
  WHEN 'Reviewer' THEN 'REVIEWER'
  WHEN 'Author' THEN 'AUTHOR'
  WHEN 'Production Editor' THEN 'PRODUCTION_EDITOR'
  WHEN 'Read-only Auditor' THEN 'READ_ONLY_AUDITOR'
  ELSE 'LEGACY_' || UPPER(REPLACE(REPLACE("name", '-', '_'), ' ', '_'))
END;

UPDATE "roles"
SET "active" = false
WHERE "key" LIKE 'LEGACY_%';

ALTER TABLE "roles"
ALTER COLUMN "key" SET NOT NULL;

CREATE UNIQUE INDEX "roles_key_key" ON "roles"("key");

ALTER TABLE "user_roles"
ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "primary" BOOLEAN NOT NULL DEFAULT false;

WITH ranked_roles AS (
  SELECT "id", ROW_NUMBER() OVER (
    PARTITION BY "userId"
    ORDER BY "createdAt", "id"
  ) AS position
  FROM "user_roles"
)
UPDATE "user_roles"
SET "primary" = true
FROM ranked_roles
WHERE "user_roles"."id" = ranked_roles."id"
  AND ranked_roles.position = 1;

CREATE INDEX "user_roles_userId_active_primary_idx"
ON "user_roles"("userId", "active", "primary");

CREATE INDEX "user_roles_journalId_active_idx"
ON "user_roles"("journalId", "active");

ALTER TABLE "user_sessions"
ADD COLUMN "activeRoleKey" TEXT;
