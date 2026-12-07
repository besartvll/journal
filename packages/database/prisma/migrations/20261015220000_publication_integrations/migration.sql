BEGIN;
CREATE TABLE "integration_tasks" (
 "sequence" SERIAL NOT NULL UNIQUE, "id" UUID PRIMARY KEY, "journalId" UUID NOT NULL, "manuscriptId" UUID NOT NULL,
 "recipientId" TEXT NOT NULL DEFAULT '', "provider" TEXT NOT NULL,
 "environment" TEXT NOT NULL, "fingerprint" TEXT NOT NULL, "idempotencyKey" TEXT NOT NULL,
 "payload" JSONB NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING',
 "attempts" INTEGER NOT NULL DEFAULT 0, "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "lockedUntil" TIMESTAMP(3), "lockToken" TEXT, "batchId" TEXT,
 "submittedAt" TIMESTAMP(3), "completedAt" TIMESTAMP(3), "remoteId" TEXT,
 "lastError" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "integration_tasks_status_check" CHECK ("status" IN ('PENDING','PROCESSING','SUBMITTED','SUCCEEDED','WARNING','BLOCKED','FAILED','SUPERSEDED'))
);
CREATE UNIQUE INDEX "integration_tasks_idempotencyKey_key" ON "integration_tasks"("idempotencyKey");
CREATE INDEX "integration_tasks_status_nextAttemptAt_idx" ON "integration_tasks"("status","nextAttemptAt");
CREATE INDEX "integration_tasks_manuscriptId_provider_recipientId_createdAt_idx" ON "integration_tasks"("manuscriptId","provider","recipientId","createdAt");
CREATE TABLE "orcid_grants" (
 "userId" UUID PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
 "orcid" TEXT NOT NULL, "environment" TEXT NOT NULL, "clientId" TEXT NOT NULL,
 "encryptedToken" TEXT NOT NULL, "expiresAt" TIMESTAMP(3), "revokedAt" TIMESTAMP(3),
 "updatedAt" TIMESTAMP(3) NOT NULL
);
COMMIT;
