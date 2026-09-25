/*
  Warnings:

  - A unique constraint covering the columns `[typesetFileId]` on the table `production_records` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
ALTER TYPE "FileCategory" ADD VALUE 'TYPESET_MANUSCRIPT';

-- AlterTable
ALTER TABLE "production_records" ADD COLUMN     "typesetFileId" UUID,
ADD COLUMN     "typesettingCompletedAt" TIMESTAMP(3),
ADD COLUMN     "typesettingStartedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "production_records_typesetFileId_key" ON "production_records"("typesetFileId");

-- AddForeignKey
ALTER TABLE "production_records" ADD CONSTRAINT "production_records_typesetFileId_fkey" FOREIGN KEY ("typesetFileId") REFERENCES "manuscript_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
