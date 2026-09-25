-- Add journal-scoped administration permission for Editor-in-Chief and Managing Editor.

INSERT INTO "permissions" ("id", "key", "description")
VALUES (
  gen_random_uuid(),
  'journals.manage_settings',
  'Manage journal settings'
)
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT
  roles."id",
  permissions."id"
FROM "roles"
CROSS JOIN "permissions"
WHERE roles."key" IN ('EDITOR_IN_CHIEF', 'MANAGING_EDITOR')
  AND permissions."key" = 'journals.manage_settings'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;