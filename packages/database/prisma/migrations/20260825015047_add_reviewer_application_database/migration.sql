/*
  Warnings:

  - A unique constraint covering the columns `[applicationId]` on the table `reviewers` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `updatedAt` to the `reviewer_jel_codes` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "ReviewerApplicationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'MORE_INFORMATION_REQUIRED', 'APPROVED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "ReviewerExpertiseLevel" AS ENUM ('HIGH', 'MODERATE', 'WORKING_KNOWLEDGE');

-- CreateEnum
CREATE TYPE "ReviewerApplicationDocumentType" AS ENUM ('CV', 'OTHER');

-- AlterTable
ALTER TABLE "reviewer_jel_codes" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "expertiseLevel" "ReviewerExpertiseLevel" NOT NULL DEFAULT 'HIGH',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "verified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "verifiedAt" TIMESTAMP(3),
ADD COLUMN     "verifiedById" UUID;

-- AlterTable
ALTER TABLE "reviewers" ADD COLUMN     "academicTitle" TEXT,
ADD COLUMN     "applicationId" UUID,
ADD COLUMN     "biography" TEXT,
ADD COLUMN     "department" TEXT,
ADD COLUMN     "highestAcademicDegree" TEXT,
ADD COLUMN     "institutionalProfileUrl" TEXT,
ADD COLUMN     "journalsReviewed" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "peerReviewedPublications" INTEGER,
ADD COLUMN     "previousReviewExperience" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "researchInterests" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "yearsResearchExperience" INTEGER;

-- CreateTable
CREATE TABLE "reviewer_applications" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "country" TEXT,
    "institution" TEXT,
    "department" TEXT,
    "academicTitle" TEXT,
    "highestAcademicDegree" TEXT,
    "institutionalProfileUrl" TEXT,
    "orcid" TEXT,
    "scopusAuthorId" TEXT,
    "wosResearcherId" TEXT,
    "googleScholarUrl" TEXT,
    "researchInterests" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "yearsResearchExperience" INTEGER,
    "peerReviewedPublications" INTEGER,
    "previousReviewExperience" BOOLEAN NOT NULL DEFAULT false,
    "journalsReviewed" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "biography" TEXT,
    "status" "ReviewerApplicationStatus" NOT NULL DEFAULT 'DRAFT',
    "conflictOfInterestAccepted" BOOLEAN NOT NULL DEFAULT false,
    "confidentialityAccepted" BOOLEAN NOT NULL DEFAULT false,
    "responsibleAiAccepted" BOOLEAN NOT NULL DEFAULT false,
    "informationAccuracyConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "submittedAt" TIMESTAMP(3),
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "reviewer_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviewer_application_jel_codes" (
    "applicationId" UUID NOT NULL,
    "jelCodeId" UUID NOT NULL,
    "expertiseLevel" "ReviewerExpertiseLevel" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviewer_application_jel_codes_pkey" PRIMARY KEY ("applicationId","jelCodeId")
);

-- CreateTable
CREATE TABLE "reviewer_application_documents" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "documentType" "ReviewerApplicationDocumentType" NOT NULL DEFAULT 'CV',
    "originalFilename" TEXT NOT NULL,
    "generatedStorageFilename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "checksum" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "reviewer_application_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reviewer_applications_email_idx" ON "reviewer_applications"("email");

-- CreateIndex
CREATE INDEX "reviewer_applications_status_submittedAt_idx" ON "reviewer_applications"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "reviewer_application_jel_codes_jelCodeId_expertiseLevel_idx" ON "reviewer_application_jel_codes"("jelCodeId", "expertiseLevel");

-- CreateIndex
CREATE INDEX "reviewer_application_documents_applicationId_documentType_a_idx" ON "reviewer_application_documents"("applicationId", "documentType", "active");

-- CreateIndex
CREATE INDEX "reviewer_jel_codes_jelCodeId_expertiseLevel_active_idx" ON "reviewer_jel_codes"("jelCodeId", "expertiseLevel", "active");

-- CreateIndex
CREATE INDEX "reviewer_jel_codes_verified_active_idx" ON "reviewer_jel_codes"("verified", "active");

-- CreateIndex
CREATE UNIQUE INDEX "reviewers_applicationId_key" ON "reviewers"("applicationId");

-- CreateIndex
CREATE INDEX "reviewers_institution_idx" ON "reviewers"("institution");

-- CreateIndex
CREATE INDEX "reviewers_country_idx" ON "reviewers"("country");

-- AddForeignKey
ALTER TABLE "reviewer_applications" ADD CONSTRAINT "reviewer_applications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_applications" ADD CONSTRAINT "reviewer_applications_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_application_jel_codes" ADD CONSTRAINT "reviewer_application_jel_codes_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "reviewer_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_application_jel_codes" ADD CONSTRAINT "reviewer_application_jel_codes_jelCodeId_fkey" FOREIGN KEY ("jelCodeId") REFERENCES "jel_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_application_documents" ADD CONSTRAINT "reviewer_application_documents_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "reviewer_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewers" ADD CONSTRAINT "reviewers_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "reviewer_applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_jel_codes" ADD CONSTRAINT "reviewer_jel_codes_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
