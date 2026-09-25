-- CreateEnum
CREATE TYPE "ReviewDeadlineExtensionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "review_deadline_extension_requests" (
    "id" UUID NOT NULL,
    "reviewerAssignmentId" UUID NOT NULL,
    "requestedById" UUID NOT NULL,
    "currentDueAt" TIMESTAMP(3) NOT NULL,
    "requestedDueAt" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ReviewDeadlineExtensionStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "review_deadline_extension_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "review_deadline_extension_requests_reviewerAssignmentId_sta_idx" ON "review_deadline_extension_requests"("reviewerAssignmentId", "status");

-- CreateIndex
CREATE INDEX "review_deadline_extension_requests_requestedById_idx" ON "review_deadline_extension_requests"("requestedById");

-- AddForeignKey
ALTER TABLE "review_deadline_extension_requests" ADD CONSTRAINT "review_deadline_extension_requests_reviewerAssignmentId_fkey" FOREIGN KEY ("reviewerAssignmentId") REFERENCES "reviewer_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
