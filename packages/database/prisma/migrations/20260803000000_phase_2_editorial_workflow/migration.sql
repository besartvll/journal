-- Phase 2 adds workflow records without removing or rewriting existing editorial data.

ALTER TYPE "FileCategory" ADD VALUE IF NOT EXISTS 'ANONYMOUS_SUPPLEMENTARY';
ALTER TYPE "FileCategory" ADD VALUE IF NOT EXISTS 'IDENTIFYING_SUPPLEMENTARY';
ALTER TYPE "FileCategory" ADD VALUE IF NOT EXISTS 'OTHER_EDITORIAL_FILE';

CREATE TYPE "FileProcessingStatus" AS ENUM (
  'PENDING_UPLOAD',
  'UPLOADED',
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED'
);

CREATE TYPE "ScreeningOutcome" AS ENUM (
  'RETURN_FOR_CORRECTION',
  'DESK_REJECT',
  'PROCEED_TO_REVIEW'
);

CREATE TYPE "ReviewRoundStatus" AS ENUM (
  'REVIEWER_SELECTION',
  'INVITING',
  'UNDER_REVIEW',
  'REVIEWS_COMPLETED',
  'CANCELLED'
);

CREATE TYPE "ReviewerRecommendation" AS ENUM (
  'ACCEPT',
  'MINOR_REVISION',
  'MAJOR_REVISION',
  'REJECT',
  'RESUBMIT_FOR_REVIEW'
);

ALTER TABLE "manuscripts"
  ADD COLUMN "fundingInformation" TEXT,
  ADD COLUMN "conflictOfInterest" TEXT,
  ADD COLUMN "ethicalDeclarations" TEXT,
  ADD COLUMN "dataAvailability" TEXT,
  ADD COLUMN "originalityConfirmed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "notUnderReviewElsewhere" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "manuscript_files"
  ADD COLUMN "processingStatus" "FileProcessingStatus",
  ADD COLUMN "reviewerApprovedAt" TIMESTAMP(3),
  ADD COLUMN "reviewerApprovedById" UUID,
  ADD COLUMN "metadataSanitizedAt" TIMESTAMP(3),
  ADD COLUMN "metadataSanitizationNote" TEXT;

UPDATE "manuscript_files"
SET "processingStatus" = CASE
  WHEN "visibility" IN ('REVIEWER_VISIBLE', 'PUBLIC')
    AND "category" IN ('ANONYMOUS_MANUSCRIPT', 'SUPPLEMENTARY_MATERIAL')
    THEN 'APPROVED'::"FileProcessingStatus"
  ELSE 'UPLOADED'::"FileProcessingStatus"
END;

UPDATE "manuscript_files"
SET "reviewerApprovedAt" = "uploadedAt"
WHERE "processingStatus" = 'APPROVED';

ALTER TABLE "manuscript_files"
  ALTER COLUMN "processingStatus" SET NOT NULL,
  ALTER COLUMN "processingStatus" SET DEFAULT 'PENDING_UPLOAD';

CREATE TABLE "editorial_screenings" (
  "id" UUID NOT NULL,
  "manuscriptId" UUID NOT NULL,
  "versionId" UUID NOT NULL,
  "screenedById" UUID NOT NULL,
  "completenessPassed" BOOLEAN NOT NULL,
  "scopePassed" BOOLEAN NOT NULL,
  "anonymizationPassed" BOOLEAN NOT NULL,
  "ethicsPassed" BOOLEAN NOT NULL,
  "conflictPassed" BOOLEAN NOT NULL,
  "plagiarismPassed" BOOLEAN NOT NULL,
  "filesPassed" BOOLEAN NOT NULL,
  "formattingPassed" BOOLEAN NOT NULL,
  "plagiarismNotes" TEXT,
  "outcome" "ScreeningOutcome" NOT NULL,
  "message" TEXT NOT NULL,
  "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "editorial_screenings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "review_rounds" (
  "id" UUID NOT NULL,
  "manuscriptId" UUID NOT NULL,
  "versionId" UUID NOT NULL,
  "roundNumber" INTEGER NOT NULL,
  "status" "ReviewRoundStatus" NOT NULL DEFAULT 'REVIEWER_SELECTION',
  "requiredReviewCount" INTEGER NOT NULL DEFAULT 2,
  "createdById" UUID NOT NULL,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "review_rounds_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "reviewer_assignments"
  ADD COLUMN "reviewRoundId" UUID,
  ADD COLUMN "declineReason" TEXT,
  ADD COLUMN "replacementForId" UUID,
  ADD COLUMN "invitationTokenHash" TEXT;

ALTER TABLE "review_reports"
  ADD COLUMN "reviewRoundId" UUID,
  ADD COLUMN "recommendationCode" "ReviewerRecommendation",
  ADD COLUMN "overallAssessment" TEXT,
  ADD COLUMN "originalityAssessment" TEXT,
  ADD COLUMN "methodologyAssessment" TEXT,
  ADD COLUMN "literatureReviewAssessment" TEXT,
  ADD COLUMN "clarityStructureAssessment" TEXT,
  ADD COLUMN "academicContributionAssessment" TEXT,
  ADD COLUMN "ethicsConcerns" TEXT,
  ADD COLUMN "annotatedFileId" UUID;

ALTER TABLE "audit_logs"
  ADD COLUMN "sessionId" UUID,
  ADD COLUMN "activeRoleKey" TEXT,
  ADD COLUMN "manuscriptId" UUID,
  ADD COLUMN "versionId" UUID,
  ADD COLUMN "reviewRoundId" UUID,
  ADD COLUMN "metadata" JSONB;

-- Preserve current Reviewer assignments by placing each existing version in round 1.
INSERT INTO "review_rounds" (
  "id",
  "manuscriptId",
  "versionId",
  "roundNumber",
  "status",
  "requiredReviewCount",
  "createdById",
  "startedAt",
  "completedAt"
)
SELECT
  gen_random_uuid(),
  assignments."manuscriptId",
  assignments."versionId",
  1,
  CASE
    WHEN manuscripts."status" = 'REVIEWS_COMPLETED' THEN 'REVIEWS_COMPLETED'::"ReviewRoundStatus"
    WHEN manuscripts."status" IN ('UNDER_REVIEW', 'REVIEWS_PARTIALLY_RECEIVED') THEN 'UNDER_REVIEW'::"ReviewRoundStatus"
    ELSE 'INVITING'::"ReviewRoundStatus"
  END,
  2,
  COALESCE(
    (ARRAY_AGG(assignments."handlingEditorId") FILTER (WHERE assignments."handlingEditorId" IS NOT NULL))[1],
    (ARRAY_AGG(manuscripts."createdById") FILTER (WHERE manuscripts."createdById" IS NOT NULL))[1]
  ),
  MIN(assignments."invitationSentAt"),
  CASE WHEN manuscripts."status" = 'REVIEWS_COMPLETED' THEN CURRENT_TIMESTAMP ELSE NULL END
FROM "reviewer_assignments" assignments
JOIN "manuscripts" manuscripts ON manuscripts."id" = assignments."manuscriptId"
WHERE COALESCE(assignments."handlingEditorId", manuscripts."createdById") IS NOT NULL
GROUP BY assignments."manuscriptId", assignments."versionId", manuscripts."status";

UPDATE "reviewer_assignments" assignments
SET "reviewRoundId" = rounds."id"
FROM "review_rounds" rounds
WHERE rounds."versionId" = assignments."versionId"
  AND rounds."roundNumber" = 1;

UPDATE "review_reports" reports
SET "reviewRoundId" = assignments."reviewRoundId",
    "recommendationCode" = CASE
      WHEN UPPER(REPLACE(reports."recommendation", ' ', '_')) = 'ACCEPT' THEN 'ACCEPT'::"ReviewerRecommendation"
      WHEN UPPER(REPLACE(reports."recommendation", ' ', '_')) = 'MINOR_REVISION' THEN 'MINOR_REVISION'::"ReviewerRecommendation"
      WHEN UPPER(REPLACE(reports."recommendation", ' ', '_')) = 'MAJOR_REVISION' THEN 'MAJOR_REVISION'::"ReviewerRecommendation"
      WHEN UPPER(REPLACE(reports."recommendation", ' ', '_')) = 'REJECT' THEN 'REJECT'::"ReviewerRecommendation"
      WHEN UPPER(REPLACE(reports."recommendation", ' ', '_')) = 'RESUBMIT_FOR_REVIEW' THEN 'RESUBMIT_FOR_REVIEW'::"ReviewerRecommendation"
      ELSE NULL
    END
FROM "reviewer_assignments" assignments
WHERE assignments."id" = reports."assignmentId";

CREATE UNIQUE INDEX "review_rounds_manuscriptId_roundNumber_key"
  ON "review_rounds"("manuscriptId", "roundNumber");
CREATE INDEX "review_rounds_versionId_status_idx"
  ON "review_rounds"("versionId", "status");
CREATE INDEX "editorial_screenings_manuscriptId_completedAt_idx"
  ON "editorial_screenings"("manuscriptId", "completedAt");
CREATE INDEX "editorial_screenings_versionId_outcome_idx"
  ON "editorial_screenings"("versionId", "outcome");
CREATE INDEX "reviewer_assignments_reviewRoundId_status_idx"
  ON "reviewer_assignments"("reviewRoundId", "status");
CREATE INDEX "review_reports_reviewRoundId_submittedAt_idx"
  ON "review_reports"("reviewRoundId", "submittedAt");
CREATE INDEX "audit_logs_manuscriptId_createdAt_idx"
  ON "audit_logs"("manuscriptId", "createdAt");

ALTER TABLE "editorial_screenings"
  ADD CONSTRAINT "editorial_screenings_manuscriptId_fkey"
  FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "editorial_screenings"
  ADD CONSTRAINT "editorial_screenings_versionId_fkey"
  FOREIGN KEY ("versionId") REFERENCES "manuscript_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "review_rounds"
  ADD CONSTRAINT "review_rounds_manuscriptId_fkey"
  FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "review_rounds"
  ADD CONSTRAINT "review_rounds_versionId_fkey"
  FOREIGN KEY ("versionId") REFERENCES "manuscript_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reviewer_assignments"
  ADD CONSTRAINT "reviewer_assignments_reviewRoundId_fkey"
  FOREIGN KEY ("reviewRoundId") REFERENCES "review_rounds"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "review_reports"
  ADD CONSTRAINT "review_reports_reviewRoundId_fkey"
  FOREIGN KEY ("reviewRoundId") REFERENCES "review_rounds"("id") ON DELETE CASCADE ON UPDATE CASCADE;
