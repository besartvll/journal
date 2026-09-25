-- AlterEnum
ALTER TYPE "FileCategory" ADD VALUE 'PROOFREAD_MANUSCRIPT';

-- AlterEnum
ALTER TYPE "ProductionStatus" ADD VALUE 'PROOFREADING';

-- AlterTable
ALTER TABLE "production_records" ADD COLUMN     "proofreadingCompletedAt" TIMESTAMP(3),
ADD COLUMN     "proofreadingStartedAt" TIMESTAMP(3);
