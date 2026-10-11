-- CreateEnum
CREATE TYPE "IssueStatus" AS ENUM ('DRAFT', 'READY_FOR_PUBLICATION', 'SCHEDULED', 'PUBLISHED');

-- AlterTable
ALTER TABLE "issues" ADD COLUMN     "scheduledAt" TIMESTAMP(3),
ADD COLUMN     "status" "IssueStatus" NOT NULL DEFAULT 'DRAFT';
