-- Add nullable finalization ownership and lease fields.
-- Existing branding assets remain compatible.

ALTER TABLE "branding_assets"
    ADD COLUMN "finalizationToken" UUID,
    ADD COLUMN "finalizationLeaseUntil" TIMESTAMP(3);