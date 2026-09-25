-- AlterTable
ALTER TABLE "communication_logs" ADD COLUMN     "emailCategory" TEXT,
ADD COLUMN     "fromEmail" TEXT,
ADD COLUMN     "fromName" TEXT,
ADD COLUMN     "replyToEmail" TEXT,
ADD COLUMN     "senderIdentity" TEXT;

-- AlterTable
ALTER TABLE "email_queue" ADD COLUMN     "emailCategory" TEXT,
ADD COLUMN     "fromEmail" TEXT,
ADD COLUMN     "fromName" TEXT,
ADD COLUMN     "replyToEmail" TEXT,
ADD COLUMN     "senderIdentity" TEXT;
