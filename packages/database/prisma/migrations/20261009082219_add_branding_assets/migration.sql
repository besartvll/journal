-- CreateTable
CREATE TABLE "branding_assets" (
    "id" UUID NOT NULL,
    "journalId" UUID,
    "kind" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "checksum" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "uploadedById" UUID NOT NULL,
    "processingStatus" TEXT NOT NULL DEFAULT 'PENDING_UPLOAD',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "branding_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "branding_assets_storagePath_key" ON "branding_assets"("storagePath");

-- CreateIndex
CREATE INDEX "branding_assets_journalId_idx" ON "branding_assets"("journalId");

-- CreateIndex
CREATE INDEX "branding_assets_uploadedById_idx" ON "branding_assets"("uploadedById");

-- AddForeignKey
ALTER TABLE "branding_assets" ADD CONSTRAINT "branding_assets_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branding_assets" ADD CONSTRAINT "branding_assets_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
