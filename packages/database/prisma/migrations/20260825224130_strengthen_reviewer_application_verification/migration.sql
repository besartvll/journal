-- AlterTable
ALTER TABLE "reviewer_applications" ADD COLUMN     "affiliationVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "expertiseVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "identityVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "institutionalEmail" TEXT,
ADD COLUMN     "publicationsVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "scholarlyProfileVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "verificationNote" TEXT;

-- AlterTable
ALTER TABLE "reviewers" ADD COLUMN     "verified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "verifiedAt" TIMESTAMP(3),
ADD COLUMN     "verifiedById" UUID;

-- CreateTable
CREATE TABLE "reviewer_application_publications" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "journal" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "doi" TEXT,
    "url" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reviewer_application_publications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reviewer_application_publications_applicationId_year_idx" ON "reviewer_application_publications"("applicationId", "year");

-- CreateIndex
CREATE INDEX "reviewer_application_publications_doi_idx" ON "reviewer_application_publications"("doi");

-- AddForeignKey
ALTER TABLE "reviewer_application_publications" ADD CONSTRAINT "reviewer_application_publications_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "reviewer_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewers" ADD CONSTRAINT "reviewers_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
