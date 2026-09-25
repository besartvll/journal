-- AlterTable
ALTER TABLE "reviewer_assignments" ADD COLUMN     "withdrawalComment" TEXT,
ADD COLUMN     "withdrawalReason" TEXT,
ADD COLUMN     "withdrawnAt" TIMESTAMP(3),
ADD COLUMN     "withdrawnById" UUID;
