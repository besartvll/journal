/*
  Warnings:

  - A unique constraint covering the columns `[authorAnnotatedProofFileId]` on the table `production_records` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
ALTER TYPE "FileCategory" ADD VALUE 'AUTHOR_ANNOTATED_PROOF';

-- AlterTable
ALTER TABLE "production_records" ADD COLUMN     "authorAnnotatedProofFileId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "production_records_authorAnnotatedProofFileId_key" ON "production_records"("authorAnnotatedProofFileId");

-- AddForeignKey
ALTER TABLE "production_records" ADD CONSTRAINT "production_records_authorAnnotatedProofFileId_fkey" FOREIGN KEY ("authorAnnotatedProofFileId") REFERENCES "manuscript_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
