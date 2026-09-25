/*
  Warnings:

  - A unique constraint covering the columns `[acceptedSourceFileId]` on the table `production_records` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[copyeditedFileId]` on the table `production_records` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[proofFileId]` on the table `production_records` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[proofCorrectionsFileId]` on the table `production_records` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[finalApprovedProofFileId]` on the table `production_records` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "AuthorProofStatus" AS ENUM ('NOT_SENT', 'AWAITING_AUTHOR', 'CORRECTIONS_REQUESTED', 'APPROVED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FileCategory" ADD VALUE 'COPYEDITED_MANUSCRIPT';
ALTER TYPE "FileCategory" ADD VALUE 'PROOF_CORRECTIONS';
ALTER TYPE "FileCategory" ADD VALUE 'FINAL_APPROVED_PROOF';

-- AlterTable
ALTER TABLE "production_records" ADD COLUMN     "acceptedSourceFileId" UUID,
ADD COLUMN     "authorCorrectionNotes" TEXT,
ADD COLUMN     "authorProofApprovedAt" TIMESTAMP(3),
ADD COLUMN     "authorProofRespondedAt" TIMESTAMP(3),
ADD COLUMN     "authorProofStatus" "AuthorProofStatus" NOT NULL DEFAULT 'NOT_SENT',
ADD COLUMN     "copyeditedFileId" UUID,
ADD COLUMN     "copyeditingCompletedAt" TIMESTAMP(3),
ADD COLUMN     "copyeditingStartedAt" TIMESTAMP(3),
ADD COLUMN     "finalApprovedProofFileId" UUID,
ADD COLUMN     "productionPackageSnapshot" JSONB,
ADD COLUMN     "proofCorrectionsFileId" UUID,
ADD COLUMN     "proofFileId" UUID,
ADD COLUMN     "publishedAt" TIMESTAMP(3),
ADD COLUMN     "readyForPublicationAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "production_records_acceptedSourceFileId_key" ON "production_records"("acceptedSourceFileId");

-- CreateIndex
CREATE UNIQUE INDEX "production_records_copyeditedFileId_key" ON "production_records"("copyeditedFileId");

-- CreateIndex
CREATE UNIQUE INDEX "production_records_proofFileId_key" ON "production_records"("proofFileId");

-- CreateIndex
CREATE UNIQUE INDEX "production_records_proofCorrectionsFileId_key" ON "production_records"("proofCorrectionsFileId");

-- CreateIndex
CREATE UNIQUE INDEX "production_records_finalApprovedProofFileId_key" ON "production_records"("finalApprovedProofFileId");

-- AddForeignKey
ALTER TABLE "production_records" ADD CONSTRAINT "production_records_acceptedSourceFileId_fkey" FOREIGN KEY ("acceptedSourceFileId") REFERENCES "manuscript_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_records" ADD CONSTRAINT "production_records_copyeditedFileId_fkey" FOREIGN KEY ("copyeditedFileId") REFERENCES "manuscript_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_records" ADD CONSTRAINT "production_records_proofFileId_fkey" FOREIGN KEY ("proofFileId") REFERENCES "manuscript_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_records" ADD CONSTRAINT "production_records_proofCorrectionsFileId_fkey" FOREIGN KEY ("proofCorrectionsFileId") REFERENCES "manuscript_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_records" ADD CONSTRAINT "production_records_finalApprovedProofFileId_fkey" FOREIGN KEY ("finalApprovedProofFileId") REFERENCES "manuscript_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
