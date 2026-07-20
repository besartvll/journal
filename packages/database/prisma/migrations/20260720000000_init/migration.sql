-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "ReviewModel" AS ENUM ('SINGLE_BLIND', 'DOUBLE_BLIND', 'OPEN_REVIEW');

-- CreateEnum
CREATE TYPE "ManuscriptStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'ADMINISTRATIVE_CHECK', 'RETURNED_FOR_TECHNICAL_CORRECTIONS', 'AWAITING_EDITOR_ASSIGNMENT', 'EDITOR_ASSIGNED', 'UNDER_INITIAL_EDITORIAL_REVIEW', 'DESK_REJECTED', 'REVIEWER_SELECTION', 'REVIEWERS_INVITED', 'UNDER_REVIEW', 'REVIEWS_PARTIALLY_RECEIVED', 'REVIEWS_COMPLETED', 'AWAITING_EDITORIAL_DECISION', 'MAJOR_REVISION_REQUESTED', 'MINOR_REVISION_REQUESTED', 'REVISION_SUBMITTED', 'REVISION_UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'IN_COPYEDITING', 'PROOFS_SENT', 'PROOF_CORRECTIONS_RECEIVED', 'READY_FOR_PUBLICATION', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('DRAFT', 'INVITATION_PENDING', 'INVITATION_SENT', 'ACCEPTED', 'DECLINED', 'NO_RESPONSE', 'REVIEW_IN_PROGRESS', 'DUE_SOON', 'OVERDUE', 'SUBMITTED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InvitationResponse" AS ENUM ('ACCEPTED', 'DECLINED', 'NO_RESPONSE', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "DecisionType" AS ENUM ('DESK_REJECT', 'REJECT', 'MAJOR_REVISION', 'MINOR_REVISION', 'ACCEPT', 'WITHDRAWN', 'ADMINISTRATIVE_CLOSURE');

-- CreateEnum
CREATE TYPE "CommunicationDirection" AS ENUM ('INCOMING', 'OUTGOING');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('QUEUED', 'SENT', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "FileVisibility" AS ENUM ('AUTHOR_VISIBLE', 'REVIEWER_VISIBLE', 'EDITOR_ONLY', 'PRODUCTION_ONLY', 'PUBLIC');

-- CreateEnum
CREATE TYPE "FileCategory" AS ENUM ('ORIGINAL_MANUSCRIPT', 'REVISED_MANUSCRIPT', 'ANONYMOUS_MANUSCRIPT', 'TITLE_PAGE', 'COVER_LETTER', 'SUPPLEMENTARY_MATERIAL', 'ETHICAL_APPROVAL', 'DATA_FILE', 'SIMILARITY_REPORT', 'REVIEWER_ATTACHMENT', 'AUTHOR_RESPONSE_LETTER', 'MARKED_REVISION', 'CLEAN_REVISION', 'DECISION_LETTER', 'PROOF', 'COPYRIGHT_FORM', 'PUBLISHED_ARTICLE');

-- CreateEnum
CREATE TYPE "ProductionStatus" AS ENUM ('NOT_STARTED', 'COPYEDITING', 'PROOFS', 'CORRECTIONS_RECEIVED', 'READY', 'PUBLISHED');

-- CreateTable
CREATE TABLE "journals" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT NOT NULL,
    "issn" TEXT,
    "eIssn" TEXT,
    "publisher" TEXT,
    "website" TEXT,
    "contactEmail" TEXT NOT NULL,
    "editorialOfficeAddress" TEXT,
    "logoFileId" UUID,
    "defaultLanguage" TEXT NOT NULL DEFAULT 'en',
    "supportedLanguages" TEXT[] DEFAULT ARRAY['en']::TEXT[],
    "reviewModel" "ReviewModel" NOT NULL DEFAULT 'DOUBLE_BLIND',
    "defaultInvitationResponseDays" INTEGER NOT NULL DEFAULT 7,
    "defaultReviewDays" INTEGER NOT NULL DEFAULT 21,
    "defaultRevisionDays" INTEGER NOT NULL DEFAULT 30,
    "manuscriptIdFormat" TEXT NOT NULL DEFAULT '{YY}-{JOURNAL}-{SEQ4}',
    "versionIdFormat" TEXT NOT NULL DEFAULT '{MANUSCRIPT}-{VERSION3}',
    "timeZone" TEXT NOT NULL DEFAULT 'Europe/Budapest',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "journals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_settings" (
    "id" UUID NOT NULL,
    "journalId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "journal_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "orcid" TEXT,
    "institution" TEXT,
    "department" TEXT,
    "academicTitle" TEXT,
    "country" TEXT,
    "phone" TEXT,
    "biography" TEXT,
    "expertise" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "jelClassifications" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "scopusAuthorId" TEXT,
    "wosResearcherId" TEXT,
    "googleScholarUrl" TEXT,
    "emailVerifiedAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMP(3),
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "revokedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "systemRole" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "journalId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "roleId" UUID NOT NULL,
    "permissionId" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("roleId","permissionId")
);

-- CreateTable
CREATE TABLE "authors" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "orcid" TEXT,
    "institution" TEXT,
    "country" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "authors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "countries" (
    "id" UUID NOT NULL,
    "iso2" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "countries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_types" (
    "id" UUID NOT NULL,
    "journalId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "article_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jel_codes" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "jel_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "keywords" (
    "id" UUID NOT NULL,
    "value" TEXT NOT NULL,

    CONSTRAINT "keywords_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manuscripts" (
    "id" UUID NOT NULL,
    "journalId" UUID NOT NULL,
    "manuscriptId" TEXT,
    "submissionDate" TIMESTAMP(3),
    "title" TEXT NOT NULL,
    "shortTitle" TEXT,
    "abstract" TEXT NOT NULL,
    "articleTypeId" UUID NOT NULL,
    "researchArea" TEXT,
    "language" TEXT NOT NULL DEFAULT 'en',
    "correspondingAuthorId" UUID,
    "currentVersionId" UUID,
    "status" "ManuscriptStatus" NOT NULL DEFAULT 'DRAFT',
    "handlingEditorId" UUID,
    "sectionEditorId" UUID,
    "latestDecisionId" UUID,
    "decisionDate" TIMESTAMP(3),
    "doi" TEXT,
    "volume" TEXT,
    "issue" TEXT,
    "pageRange" TEXT,
    "publicationDate" TIMESTAMP(3),
    "coverLetter" TEXT,
    "notes" TEXT,
    "internalNotes" TEXT,
    "createdById" UUID,
    "updatedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "manuscripts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manuscript_authors" (
    "id" UUID NOT NULL,
    "manuscriptId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "authorOrder" INTEGER NOT NULL,
    "authorRole" TEXT NOT NULL,
    "affiliation" TEXT,
    "isCorresponding" BOOLEAN NOT NULL DEFAULT false,
    "contributionStatement" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "manuscript_authors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manuscript_versions" (
    "id" UUID NOT NULL,
    "manuscriptId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "versionId" TEXT NOT NULL,
    "titleSnapshot" TEXT NOT NULL,
    "abstractSnapshot" TEXT NOT NULL,
    "status" "ManuscriptStatus" NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL,
    "submittedById" UUID,
    "lockedAt" TIMESTAMP(3),
    "metadataSnapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "manuscript_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manuscript_files" (
    "id" UUID NOT NULL,
    "manuscriptId" UUID NOT NULL,
    "versionId" UUID,
    "originalFilename" TEXT NOT NULL,
    "generatedStorageFilename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "checksum" TEXT NOT NULL,
    "uploadedById" UUID,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "category" "FileCategory" NOT NULL,
    "visibility" "FileVisibility" NOT NULL,
    "storagePath" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "manuscript_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "editorial_board_members" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "position" TEXT,
    "institution" TEXT,
    "country" TEXT,
    "expertise" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "jelClassifications" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "maximumActiveManuscripts" INTEGER NOT NULL DEFAULT 5,
    "currentActiveAssignments" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "editorial_board_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "editor_assignments" (
    "id" UUID NOT NULL,
    "manuscriptId" UUID NOT NULL,
    "editorId" UUID NOT NULL,
    "assignmentRole" TEXT NOT NULL,
    "assignedById" UUID,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,

    CONSTRAINT "editor_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviewers" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "institution" TEXT,
    "country" TEXT,
    "orcid" TEXT,
    "scopusAuthorId" TEXT,
    "wosResearcherId" TEXT,
    "googleScholarUrl" TEXT,
    "expertise" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "maximumActiveReviews" INTEGER NOT NULL DEFAULT 3,
    "currentActiveReviews" INTEGER NOT NULL DEFAULT 0,
    "averageCompletionDays" DECIMAL(5,2),
    "lastReviewCompletedAt" TIMESTAMP(3),
    "invitationAcceptanceRate" DECIMAL(5,2),
    "onTimeReviewRate" DECIMAL(5,2),
    "totalReviewsCompleted" INTEGER NOT NULL DEFAULT 0,
    "reviewerRating" DECIMAL(3,2),
    "conflictNotes" TEXT,
    "blacklisted" BOOLEAN NOT NULL DEFAULT false,
    "blacklistReason" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "reviewers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviewer_jel_codes" (
    "reviewerId" UUID NOT NULL,
    "jelCodeId" UUID NOT NULL,

    CONSTRAINT "reviewer_jel_codes_pkey" PRIMARY KEY ("reviewerId","jelCodeId")
);

-- CreateTable
CREATE TABLE "reviewer_assignments" (
    "id" UUID NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "manuscriptId" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,
    "reviewerName" TEXT NOT NULL,
    "handlingEditorId" UUID,
    "invitationSentAt" TIMESTAMP(3),
    "invitationResponseDueAt" TIMESTAMP(3),
    "invitationResponse" "InvitationResponse" NOT NULL DEFAULT 'NO_RESPONSE',
    "invitationResponseAt" TIMESTAMP(3),
    "reviewDueAt" TIMESTAMP(3),
    "reviewSubmittedAt" TIMESTAMP(3),
    "recommendation" TEXT,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'DRAFT',
    "reminderCount" INTEGER NOT NULL DEFAULT 0,
    "lastReminderAt" TIMESTAMP(3),
    "reviewAcknowledgmentSent" BOOLEAN NOT NULL DEFAULT false,
    "certificateId" TEXT,
    "notes" TEXT,
    "conflictOfInterestDeclaration" TEXT,
    "confidentialityAgreementAccepted" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "reviewer_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_forms" (
    "id" UUID NOT NULL,
    "journalId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "review_forms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_form_questions" (
    "id" UUID NOT NULL,
    "formId" UUID NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "helpText" TEXT,
    "type" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "options" JSONB,

    CONSTRAINT "review_form_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_reports" (
    "id" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "recommendation" TEXT NOT NULL,
    "confidentialCommentsToEditor" TEXT,
    "commentsToAuthors" TEXT NOT NULL,
    "conflictOfInterestDeclaration" TEXT,
    "draft" BOOLEAN NOT NULL DEFAULT true,
    "submittedAt" TIMESTAMP(3),
    "lockedAt" TIMESTAMP(3),
    "reopenedAt" TIMESTAMP(3),
    "reopenedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "review_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_answers" (
    "id" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "value" JSONB NOT NULL,

    CONSTRAINT "review_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revision_requests" (
    "id" UUID NOT NULL,
    "manuscriptId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "versionId" UUID NOT NULL,
    "revisionType" TEXT NOT NULL,
    "decisionDate" TIMESTAMP(3) NOT NULL,
    "revisionRequestedAt" TIMESTAMP(3) NOT NULL,
    "revisionDueAt" TIMESTAMP(3),
    "revisedManuscriptReceivedAt" TIMESTAMP(3),
    "handlingEditorId" UUID,
    "decision" "DecisionType" NOT NULL,
    "status" TEXT NOT NULL,
    "authorResponseLetterFileId" UUID,
    "revisedManuscriptFileId" UUID,
    "markedManuscriptFileId" UUID,
    "cleanManuscriptFileId" UUID,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "revision_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "editorial_decisions" (
    "id" UUID NOT NULL,
    "manuscriptId" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "decisionType" "DecisionType" NOT NULL,
    "decisionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decisionMakerId" UUID,
    "handlingEditorRecommendation" TEXT,
    "editorInChiefApprovalId" UUID,
    "decisionLetter" TEXT NOT NULL,
    "includedReviewerComments" JSONB,
    "excludedConfidentialComments" BOOLEAN NOT NULL DEFAULT true,
    "revisionDueAt" TIMESTAMP(3),
    "immutableSnapshot" JSONB NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "editorial_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communication_logs" (
    "id" UUID NOT NULL,
    "manuscriptId" UUID,
    "versionId" UUID,
    "handlingEditorId" UUID,
    "correspondingAuthorEmail" TEXT,
    "toEmail" TEXT NOT NULL,
    "coAuthorEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ccEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recipientType" TEXT NOT NULL,
    "communicationType" TEXT NOT NULL,
    "communicationDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "subject" TEXT NOT NULL,
    "direction" "CommunicationDirection" NOT NULL,
    "deliveryStatus" "DeliveryStatus" NOT NULL DEFAULT 'QUEUED',
    "emailTemplateId" UUID,
    "smtpMessageId" TEXT,
    "relatedReviewerAssignmentId" UUID,
    "relatedEditorialDecisionId" UUID,
    "relatedRevisionId" UUID,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "communication_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_templates" (
    "id" UUID NOT NULL,
    "templateName" TEXT NOT NULL,
    "communicationType" TEXT NOT NULL,
    "subjectTemplate" TEXT NOT NULL,
    "htmlBody" TEXT NOT NULL,
    "plainTextBody" TEXT NOT NULL,
    "availableVariables" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "journalId" UUID NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "lastUpdatedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_queue" (
    "id" UUID NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "toEmail" TEXT NOT NULL,
    "ccEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "subject" TEXT NOT NULL,
    "htmlBody" TEXT NOT NULL,
    "plainTextBody" TEXT NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "smtpMessageId" TEXT,
    "failureReason" TEXT,
    "scheduledFor" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_queue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "journalId" UUID,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminder_rules" (
    "id" UUID NOT NULL,
    "journalId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "offsetDays" INTEGER NOT NULL,
    "relativeTo" TEXT NOT NULL,
    "recipientTypes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "templateId" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reminder_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminder_executions" (
    "id" UUID NOT NULL,
    "ruleId" UUID NOT NULL,
    "reviewerAssignmentId" UUID,
    "manuscriptId" UUID,
    "revisionRequestId" UUID,
    "executionKey" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "executedAt" TIMESTAMP(3),
    "deliveryStatus" "DeliveryStatus" NOT NULL DEFAULT 'QUEUED',
    "emailQueueId" UUID,
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminder_executions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manuscript_status_history" (
    "id" UUID NOT NULL,
    "manuscriptId" UUID NOT NULL,
    "versionId" UUID,
    "previousStatus" "ManuscriptStatus",
    "newStatus" "ManuscriptStatus" NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changedById" UUID,
    "reason" TEXT,
    "internalNote" TEXT,
    "editorialDecisionId" UUID,

    CONSTRAINT "manuscript_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_records" (
    "id" UUID NOT NULL,
    "manuscriptId" UUID NOT NULL,
    "status" "ProductionStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "copyeditorId" UUID,
    "proofsSentAt" TIMESTAMP(3),
    "correctionsAt" TIMESTAMP(3),
    "doi" TEXT,
    "volumeId" UUID,
    "issueId" UUID,
    "pageRange" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "production_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "volumes" (
    "id" UUID NOT NULL,
    "journalId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "volumes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "issues" (
    "id" UUID NOT NULL,
    "volumeId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "title" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "published_articles" (
    "id" UUID NOT NULL,
    "manuscriptId" UUID NOT NULL,
    "issueId" UUID,
    "doi" TEXT,
    "title" TEXT NOT NULL,
    "pageRange" TEXT,
    "publicationDate" TIMESTAMP(3),
    "publicUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "published_articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manuscript_keywords" (
    "manuscriptId" UUID NOT NULL,
    "keywordId" UUID NOT NULL,

    CONSTRAINT "manuscript_keywords_pkey" PRIMARY KEY ("manuscriptId","keywordId")
);

-- CreateTable
CREATE TABLE "manuscript_jel_codes" (
    "manuscriptId" UUID NOT NULL,
    "jelCodeId" UUID NOT NULL,

    CONSTRAINT "manuscript_jel_codes_pkey" PRIMARY KEY ("manuscriptId","jelCodeId")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "previousValues" JSONB,
    "newValues" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "requestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "secret" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "journals_shortName_key" ON "journals"("shortName");

-- CreateIndex
CREATE UNIQUE INDEX "journal_settings_journalId_key_key" ON "journal_settings"("journalId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_email_idx" ON "users"("email");

-- CreateIndex
CREATE INDEX "user_sessions_userId_revokedAt_idx" ON "user_sessions"("userId", "revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_key_key" ON "permissions"("key");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_userId_roleId_journalId_key" ON "user_roles"("userId", "roleId", "journalId");

-- CreateIndex
CREATE UNIQUE INDEX "authors_userId_key" ON "authors"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "authors_email_key" ON "authors"("email");

-- CreateIndex
CREATE INDEX "authors_fullName_idx" ON "authors"("fullName");

-- CreateIndex
CREATE UNIQUE INDEX "countries_iso2_key" ON "countries"("iso2");

-- CreateIndex
CREATE UNIQUE INDEX "countries_name_key" ON "countries"("name");

-- CreateIndex
CREATE UNIQUE INDEX "article_types_journalId_name_key" ON "article_types"("journalId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "jel_codes_code_key" ON "jel_codes"("code");

-- CreateIndex
CREATE UNIQUE INDEX "keywords_value_key" ON "keywords"("value");

-- CreateIndex
CREATE UNIQUE INDEX "manuscripts_currentVersionId_key" ON "manuscripts"("currentVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "manuscripts_latestDecisionId_key" ON "manuscripts"("latestDecisionId");

-- CreateIndex
CREATE INDEX "manuscripts_journalId_status_idx" ON "manuscripts"("journalId", "status");

-- CreateIndex
CREATE INDEX "manuscripts_title_idx" ON "manuscripts"("title");

-- CreateIndex
CREATE INDEX "manuscripts_submissionDate_idx" ON "manuscripts"("submissionDate");

-- CreateIndex
CREATE UNIQUE INDEX "manuscripts_journalId_manuscriptId_key" ON "manuscripts"("journalId", "manuscriptId");

-- CreateIndex
CREATE INDEX "manuscript_authors_manuscriptId_isCorresponding_idx" ON "manuscript_authors"("manuscriptId", "isCorresponding");

-- CreateIndex
CREATE UNIQUE INDEX "manuscript_authors_manuscriptId_authorId_key" ON "manuscript_authors"("manuscriptId", "authorId");

-- CreateIndex
CREATE UNIQUE INDEX "manuscript_authors_manuscriptId_authorOrder_key" ON "manuscript_authors"("manuscriptId", "authorOrder");

-- CreateIndex
CREATE UNIQUE INDEX "manuscript_versions_versionId_key" ON "manuscript_versions"("versionId");

-- CreateIndex
CREATE INDEX "manuscript_versions_manuscriptId_submittedAt_idx" ON "manuscript_versions"("manuscriptId", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "manuscript_versions_manuscriptId_versionNumber_key" ON "manuscript_versions"("manuscriptId", "versionNumber");

-- CreateIndex
CREATE INDEX "manuscript_files_manuscriptId_versionId_category_idx" ON "manuscript_files"("manuscriptId", "versionId", "category");

-- CreateIndex
CREATE INDEX "editorial_board_members_active_role_idx" ON "editorial_board_members"("active", "role");

-- CreateIndex
CREATE INDEX "editor_assignments_manuscriptId_active_idx" ON "editor_assignments"("manuscriptId", "active");

-- CreateIndex
CREATE INDEX "editor_assignments_editorId_active_idx" ON "editor_assignments"("editorId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "reviewers_userId_key" ON "reviewers"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "reviewers_email_key" ON "reviewers"("email");

-- CreateIndex
CREATE INDEX "reviewers_name_idx" ON "reviewers"("name");

-- CreateIndex
CREATE INDEX "reviewers_active_blacklisted_idx" ON "reviewers"("active", "blacklisted");

-- CreateIndex
CREATE UNIQUE INDEX "reviewer_assignments_assignmentId_key" ON "reviewer_assignments"("assignmentId");

-- CreateIndex
CREATE INDEX "reviewer_assignments_versionId_status_idx" ON "reviewer_assignments"("versionId", "status");

-- CreateIndex
CREATE INDEX "reviewer_assignments_reviewerId_active_idx" ON "reviewer_assignments"("reviewerId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "review_forms_journalId_name_version_key" ON "review_forms"("journalId", "name", "version");

-- CreateIndex
CREATE UNIQUE INDEX "review_form_questions_formId_sortOrder_key" ON "review_form_questions"("formId", "sortOrder");

-- CreateIndex
CREATE INDEX "review_reports_assignmentId_idx" ON "review_reports"("assignmentId");

-- CreateIndex
CREATE UNIQUE INDEX "review_answers_reportId_questionId_key" ON "review_answers"("reportId", "questionId");

-- CreateIndex
CREATE INDEX "revision_requests_manuscriptId_status_idx" ON "revision_requests"("manuscriptId", "status");

-- CreateIndex
CREATE INDEX "editorial_decisions_manuscriptId_decisionDate_idx" ON "editorial_decisions"("manuscriptId", "decisionDate");

-- CreateIndex
CREATE INDEX "communication_logs_manuscriptId_communicationDate_idx" ON "communication_logs"("manuscriptId", "communicationDate");

-- CreateIndex
CREATE INDEX "communication_logs_communicationType_deliveryStatus_idx" ON "communication_logs"("communicationType", "deliveryStatus");

-- CreateIndex
CREATE UNIQUE INDEX "email_templates_journalId_communicationType_language_versio_key" ON "email_templates"("journalId", "communicationType", "language", "version");

-- CreateIndex
CREATE UNIQUE INDEX "email_queue_idempotencyKey_key" ON "email_queue"("idempotencyKey");

-- CreateIndex
CREATE INDEX "email_queue_status_scheduledFor_idx" ON "email_queue"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX "notifications_userId_readAt_idx" ON "notifications"("userId", "readAt");

-- CreateIndex
CREATE INDEX "notifications_category_createdAt_idx" ON "notifications"("category", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_rules_journalId_category_offsetDays_relativeTo_key" ON "reminder_rules"("journalId", "category", "offsetDays", "relativeTo");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_executions_executionKey_key" ON "reminder_executions"("executionKey");

-- CreateIndex
CREATE INDEX "reminder_executions_dueAt_deliveryStatus_idx" ON "reminder_executions"("dueAt", "deliveryStatus");

-- CreateIndex
CREATE INDEX "manuscript_status_history_manuscriptId_changedAt_idx" ON "manuscript_status_history"("manuscriptId", "changedAt");

-- CreateIndex
CREATE UNIQUE INDEX "production_records_manuscriptId_key" ON "production_records"("manuscriptId");

-- CreateIndex
CREATE UNIQUE INDEX "volumes_journalId_number_year_key" ON "volumes"("journalId", "number", "year");

-- CreateIndex
CREATE UNIQUE INDEX "issues_volumeId_number_key" ON "issues"("volumeId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "published_articles_manuscriptId_key" ON "published_articles"("manuscriptId");

-- CreateIndex
CREATE INDEX "published_articles_doi_idx" ON "published_articles"("doi");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_idx" ON "audit_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "system_settings_key_key" ON "system_settings"("key");

-- AddForeignKey
ALTER TABLE "journal_settings" ADD CONSTRAINT "journal_settings_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "authors" ADD CONSTRAINT "authors_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_types" ADD CONSTRAINT "article_types_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscripts" ADD CONSTRAINT "manuscripts_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscripts" ADD CONSTRAINT "manuscripts_articleTypeId_fkey" FOREIGN KEY ("articleTypeId") REFERENCES "article_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscripts" ADD CONSTRAINT "manuscripts_currentVersionId_fkey" FOREIGN KEY ("currentVersionId") REFERENCES "manuscript_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscripts" ADD CONSTRAINT "manuscripts_latestDecisionId_fkey" FOREIGN KEY ("latestDecisionId") REFERENCES "editorial_decisions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscript_authors" ADD CONSTRAINT "manuscript_authors_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscript_authors" ADD CONSTRAINT "manuscript_authors_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "authors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscript_versions" ADD CONSTRAINT "manuscript_versions_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscript_files" ADD CONSTRAINT "manuscript_files_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscript_files" ADD CONSTRAINT "manuscript_files_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "manuscript_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "editorial_board_members" ADD CONSTRAINT "editorial_board_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "editor_assignments" ADD CONSTRAINT "editor_assignments_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "editor_assignments" ADD CONSTRAINT "editor_assignments_editorId_fkey" FOREIGN KEY ("editorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewers" ADD CONSTRAINT "reviewers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_jel_codes" ADD CONSTRAINT "reviewer_jel_codes_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "reviewers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_jel_codes" ADD CONSTRAINT "reviewer_jel_codes_jelCodeId_fkey" FOREIGN KEY ("jelCodeId") REFERENCES "jel_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_assignments" ADD CONSTRAINT "reviewer_assignments_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_assignments" ADD CONSTRAINT "reviewer_assignments_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "manuscript_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_assignments" ADD CONSTRAINT "reviewer_assignments_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "reviewers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_form_questions" ADD CONSTRAINT "review_form_questions_formId_fkey" FOREIGN KEY ("formId") REFERENCES "review_forms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "reviewer_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "manuscript_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_answers" ADD CONSTRAINT "review_answers_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "review_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_answers" ADD CONSTRAINT "review_answers_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "review_form_questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revision_requests" ADD CONSTRAINT "revision_requests_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revision_requests" ADD CONSTRAINT "revision_requests_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "manuscript_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "editorial_decisions" ADD CONSTRAINT "editorial_decisions_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "editorial_decisions" ADD CONSTRAINT "editorial_decisions_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "manuscript_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "manuscript_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_relatedReviewerAssignmentId_fkey" FOREIGN KEY ("relatedReviewerAssignmentId") REFERENCES "reviewer_assignments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_relatedEditorialDecisionId_fkey" FOREIGN KEY ("relatedEditorialDecisionId") REFERENCES "editorial_decisions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_relatedRevisionId_fkey" FOREIGN KEY ("relatedRevisionId") REFERENCES "revision_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_emailTemplateId_fkey" FOREIGN KEY ("emailTemplateId") REFERENCES "email_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_rules" ADD CONSTRAINT "reminder_rules_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_executions" ADD CONSTRAINT "reminder_executions_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "reminder_rules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_executions" ADD CONSTRAINT "reminder_executions_reviewerAssignmentId_fkey" FOREIGN KEY ("reviewerAssignmentId") REFERENCES "reviewer_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscript_status_history" ADD CONSTRAINT "manuscript_status_history_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscript_status_history" ADD CONSTRAINT "manuscript_status_history_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "manuscript_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_records" ADD CONSTRAINT "production_records_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "volumes" ADD CONSTRAINT "volumes_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_volumeId_fkey" FOREIGN KEY ("volumeId") REFERENCES "volumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "published_articles" ADD CONSTRAINT "published_articles_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "published_articles" ADD CONSTRAINT "published_articles_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "issues"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscript_keywords" ADD CONSTRAINT "manuscript_keywords_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscript_keywords" ADD CONSTRAINT "manuscript_keywords_keywordId_fkey" FOREIGN KEY ("keywordId") REFERENCES "keywords"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscript_jel_codes" ADD CONSTRAINT "manuscript_jel_codes_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manuscript_jel_codes" ADD CONSTRAINT "manuscript_jel_codes_jelCodeId_fkey" FOREIGN KEY ("jelCodeId") REFERENCES "jel_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- PostgreSQL constraints Prisma cannot express directly.

-- Apply after the first Prisma-generated migration.
-- These PostgreSQL constraints cover rules Prisma cannot express directly.

CREATE UNIQUE INDEX IF NOT EXISTS manuscript_one_corresponding_author
  ON manuscript_authors ("manuscriptId")
  WHERE "isCorresponding" = true;

CREATE UNIQUE INDEX IF NOT EXISTS reviewer_one_active_assignment_per_version
  ON reviewer_assignments ("versionId", "reviewerId")
  WHERE active = true AND status NOT IN ('DECLINED', 'CANCELLED', 'COMPLETED');

CREATE INDEX IF NOT EXISTS manuscript_search_idx
  ON manuscripts USING gin (
    to_tsvector('english', coalesce("manuscriptId", '') || ' ' || coalesce(title, '') || ' ' || coalesce(abstract, ''))
  );

CREATE INDEX IF NOT EXISTS author_search_idx
  ON authors USING gin (
    to_tsvector('english', coalesce("fullName", '') || ' ' || coalesce(email, '') || ' ' || coalesce(orcid, ''))
  );
