ALTER TABLE "journals"
ADD COLUMN "doiCode" TEXT;

CREATE UNIQUE INDEX "journals_doiCode_key"
ON "journals"("doiCode");

INSERT INTO "permissions" ("id", "key", "description")
VALUES
  (gen_random_uuid(), 'journals.create', 'Create journals'),
  (gen_random_uuid(), 'journals.update', 'Update journal information'),
  (gen_random_uuid(), 'journals.activate', 'Activate journals'),
  (gen_random_uuid(), 'journals.deactivate', 'Deactivate journals'),
  (gen_random_uuid(), 'journals.manage_staff', 'Manage journal staff')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "roles" r
JOIN "permissions" p
  ON p."key" IN (
    'journals.create',
    'journals.update',
    'journals.activate',
    'journals.deactivate',
    'journals.manage_staff'
  )
WHERE r."key" = 'SYSTEM_ADMINISTRATOR'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;