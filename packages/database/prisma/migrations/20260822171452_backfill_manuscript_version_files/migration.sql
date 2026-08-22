-- CreateTable
CREATE TABLE "manuscript_version_files" (
    "id" UUID NOT NULL,
    "manuscriptVersionId" UUID NOT NULL,
    "manuscriptFileId" UUID NOT NULL,
    "inherited" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "manuscript_version_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "manuscript_version_files_manuscriptVersionId_idx"
ON "manuscript_version_files"("manuscriptVersionId");

-- CreateIndex
CREATE INDEX "manuscript_version_files_manuscriptFileId_idx"
ON "manuscript_version_files"("manuscriptFileId");

-- CreateIndex
CREATE UNIQUE INDEX "manuscript_version_files_manuscriptVersionId_manuscriptFile_key"
ON "manuscript_version_files"("manuscriptVersionId", "manuscriptFileId");

-- AddForeignKey
ALTER TABLE "manuscript_version_files"
ADD CONSTRAINT "manuscript_version_files_manuscriptVersionId_fkey"
FOREIGN KEY ("manuscriptVersionId")
REFERENCES "manuscript_versions"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscript_version_files"
ADD CONSTRAINT "manuscript_version_files_manuscriptFileId_fkey"
FOREIGN KEY ("manuscriptFileId")
REFERENCES "manuscript_files"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;

-- Backfill existing file/version relations
INSERT INTO "manuscript_version_files"
(
  "id",
  "manuscriptVersionId",
  "manuscriptFileId",
  "inherited",
  "createdAt"
)
SELECT
  gen_random_uuid(),
  mf."versionId",
  mf."id",
  false,
  mf."uploadedAt"
FROM "manuscript_files" mf
WHERE mf."versionId" IS NOT NULL
ON CONFLICT ("manuscriptVersionId", "manuscriptFileId") DO NOTHING;