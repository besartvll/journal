-- Add the official JEL hierarchy without replacing existing code records or links.

ALTER TABLE "jel_codes"
  ADD COLUMN "level" INTEGER,
  ADD COLUMN "parentCode" TEXT;

UPDATE "jel_codes"
SET "level" = CASE
  WHEN "code" ~ '^[A-Z]$' THEN 1
  WHEN "code" ~ '^[A-Z][0-9]$' THEN 2
  ELSE 3
END;

ALTER TABLE "jel_codes"
  ALTER COLUMN "level" SET NOT NULL;

CREATE INDEX "jel_codes_level_parentCode_code_idx"
  ON "jel_codes"("level", "parentCode", "code");

ALTER TABLE "jel_codes"
  ADD CONSTRAINT "jel_codes_parentCode_fkey"
  FOREIGN KEY ("parentCode") REFERENCES "jel_codes"("code")
  ON DELETE SET NULL ON UPDATE CASCADE;
