-- Move legacy records whose copyediting was already completed
-- from COPYEDITING into the distinct TYPESETTING production stage.
UPDATE "production_records"
SET "status" = 'TYPESETTING'
WHERE "status" = 'COPYEDITING'
  AND "copyeditingCompletedAt" IS NOT NULL;