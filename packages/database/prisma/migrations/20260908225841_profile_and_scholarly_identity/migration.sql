-- AlterTable
ALTER TABLE "users" ADD COLUMN     "institutionalProfileUrl" TEXT,
ADD COLUMN     "openAlexAuthorId" TEXT,
ADD COLUMN     "orcidVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "repecAuthorId" TEXT,
ADD COLUMN     "researchGateUrl" TEXT,
ADD COLUMN     "semanticScholarUrl" TEXT,
ADD COLUMN     "ssrnProfileUrl" TEXT;

-- CreateTable
CREATE TABLE "email_verification_tokens" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "research_publications" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "doi" TEXT,
    "journalName" TEXT,
    "publisher" TEXT,
    "publicationYear" INTEGER,
    "publicationDate" TIMESTAMP(3),
    "volume" TEXT,
    "issue" TEXT,
    "pages" TEXT,
    "source" TEXT NOT NULL DEFAULT 'CROSSREF',
    "sourceRecordId" TEXT,
    "verifiedByOrcid" BOOLEAN NOT NULL DEFAULT false,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "research_publications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_verification_tokens_tokenHash_key" ON "email_verification_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "email_verification_tokens_userId_usedAt_expiresAt_idx" ON "email_verification_tokens"("userId", "usedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "research_publications_userId_publicationYear_idx" ON "research_publications"("userId", "publicationYear");

-- CreateIndex
CREATE INDEX "research_publications_source_sourceRecordId_idx" ON "research_publications"("source", "sourceRecordId");

-- CreateIndex
CREATE UNIQUE INDEX "research_publications_userId_doi_key" ON "research_publications"("userId", "doi");

-- AddForeignKey
ALTER TABLE "email_verification_tokens" ADD CONSTRAINT "email_verification_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "research_publications" ADD CONSTRAINT "research_publications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
