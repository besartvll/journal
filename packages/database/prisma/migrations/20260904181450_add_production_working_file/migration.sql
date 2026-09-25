/*
  Warnings:

  - A unique constraint covering the columns `[workingFileId]` on the table `production_records` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
ALTER TYPE "FileCategory" ADD VALUE 'PRODUCTION_WORKING_MANUSCRIPT';

-- AlterTable
ALTER TABLE "production_records" ADD COLUMN     "workingFileId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "production_records_workingFileId_key" ON "production_records"("workingFileId");

-- AddForeignKey
ALTER TABLE "production_records" ADD CONSTRAINT "production_records_workingFileId_fkey" FOREIGN KEY ("workingFileId") REFERENCES "manuscript_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
