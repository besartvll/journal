/*
  Warnings:

  - A unique constraint covering the columns `[proofreadFileId]` on the table `production_records` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "production_records" ADD COLUMN     "proofreadFileId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "production_records_proofreadFileId_key" ON "production_records"("proofreadFileId");

-- AddForeignKey
ALTER TABLE "production_records" ADD CONSTRAINT "production_records_proofreadFileId_fkey" FOREIGN KEY ("proofreadFileId") REFERENCES "manuscript_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
