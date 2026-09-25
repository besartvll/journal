-- AlterEnum
ALTER TYPE "ReviewRoundStatus" ADD VALUE 'PREPARATION';

-- AlterTable
ALTER TABLE "review_rounds" ADD COLUMN     "confirmedHandlingEditorId" UUID,
ADD COLUMN     "handlingEditorConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "handlingEditorConfirmedById" UUID,
ADD COLUMN     "proposedHandlingEditorId" UUID,
ADD COLUMN     "sourceReviewRoundId" UUID;

-- AlterTable
ALTER TABLE "reviewer_assignments" ADD COLUMN     "sourceReviewerAssignmentId" UUID;
