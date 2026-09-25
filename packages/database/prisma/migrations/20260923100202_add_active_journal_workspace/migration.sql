-- AlterTable
ALTER TABLE "user_sessions" ADD COLUMN     "activeJournalId" UUID;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "lastActiveJournalId" UUID;

-- CreateIndex
CREATE INDEX "user_sessions_activeJournalId_idx" ON "user_sessions"("activeJournalId");

-- CreateIndex
CREATE INDEX "users_lastActiveJournalId_idx" ON "users"("lastActiveJournalId");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_lastActiveJournalId_fkey" FOREIGN KEY ("lastActiveJournalId") REFERENCES "journals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_activeJournalId_fkey" FOREIGN KEY ("activeJournalId") REFERENCES "journals"("id") ON DELETE SET NULL ON UPDATE CASCADE;
