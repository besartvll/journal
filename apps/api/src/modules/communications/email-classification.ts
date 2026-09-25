export const EMAIL_CATEGORIES = {
  account: "ACCOUNT",
  author: "AUTHOR",
  reviewer: "REVIEWER",
  editorial: "EDITORIAL",
  production: "PRODUCTION",
  system: "SYSTEM",
} as const;

export type EmailCategory =
  (typeof EMAIL_CATEGORIES)[keyof typeof EMAIL_CATEGORIES];

export const SENDER_IDENTITIES = {
  system: "SYSTEM",
  editorialOffice: "EDITORIAL_OFFICE",
  productionOffice: "PRODUCTION_OFFICE",
} as const;

export type SenderIdentity =
  (typeof SENDER_IDENTITIES)[keyof typeof SENDER_IDENTITIES];

export const COMMUNICATION_TYPES = {
  emailVerification: "EMAIL_VERIFICATION",
  passwordReset: "PASSWORD_RESET",

  submissionReceived: "SUBMISSION_RECEIVED",
  revisionRequested: "REVISION_REQUESTED",
  revisionSubmitted: "REVISION_SUBMITTED",
  decisionLetter: "DECISION_LETTER",

  reviewerInvitation: "REVIEWER_INVITATION",
  reviewReminder: "REVIEW_REMINDER",
  reviewReceived: "REVIEW_RECEIVED",
  reviewerAssignmentWithdrawn: "REVIEWER_ASSIGNMENT_WITHDRAWN",

  editorAssignment: "EDITOR_ASSIGNMENT",
  editorialRecommendation: "EDITORIAL_RECOMMENDATION",

  proofReady: "PROOF_READY",
  publicationPreparation: "PUBLICATION_PREPARATION",
  publicationNotification: "PUBLICATION_NOTIFICATION",

  accountSecurity: "ACCOUNT_SECURITY",
  roleChanged: "ROLE_CHANGED",
  accountStatusChanged: "ACCOUNT_STATUS_CHANGED",
} as const;

export type CommunicationType =
  (typeof COMMUNICATION_TYPES)[keyof typeof COMMUNICATION_TYPES];

export type SenderDefinition = {
  identity: SenderIdentity;
  name: string;
  email: string;
  replyToEmail?: string;
};

export function senderFor(
  identity: SenderIdentity,
): SenderDefinition {
  switch (identity) {
    case SENDER_IDENTITIES.editorialOffice:
      return {
        identity,
        name:
          process.env.EDITORIAL_FROM_NAME ??
          "JEA Editorial Office",
        email:
          process.env.EDITORIAL_FROM_EMAIL ??
          "editorial-office@ilirias.com",
        replyToEmail:
          process.env.EDITORIAL_REPLY_TO ??
          "editorial-office@ilirias.com",
      };

    case SENDER_IDENTITIES.productionOffice:
      return {
        identity,
        name:
          process.env.PRODUCTION_FROM_NAME ??
          "JEA Production Office",
        email:
          process.env.PRODUCTION_FROM_EMAIL ??
          "production@ilirias.com",
        replyToEmail:
          process.env.PRODUCTION_REPLY_TO ??
          "editorial-office@ilirias.com",
      };

    case SENDER_IDENTITIES.system:
    default:
      return {
        identity: SENDER_IDENTITIES.system,
        name:
          process.env.SYSTEM_FROM_NAME ??
          "JEA Journal Management System",
        email:
          process.env.SYSTEM_FROM_EMAIL ??
          "no-reply@ilirias.com",
        replyToEmail:
          process.env.SYSTEM_REPLY_TO ??
          "editorial-office@ilirias.com",
      };
  }
}
