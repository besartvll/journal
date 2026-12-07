import {
  COMMUNICATION_TYPES,
  EMAIL_CATEGORIES,
  SENDER_IDENTITIES,
} from "./email-classification";

export function buildReviewerRoleAssignedEmail(journal: {
  name: string;
  shortName: string;
}) {
  return {
    journal,
    category: EMAIL_CATEGORIES.account,
    type: COMMUNICATION_TYPES.roleChanged,
    senderIdentity: SENDER_IDENTITIES.system,
    subject: "Reviewer role assigned - " + journal.shortName,
    title: "Your Reviewer role is now active",
    intro:
      "Your reviewer application has been approved for " +
      journal.name +
      ". Your Reviewer role is now active for this journal.",
    paragraphs: [
      "Sign in and select the Reviewer workspace for " +
        journal.name +
        ". Approval for other journals requires a separate application and decision.",
      "This approval does not assign you to a manuscript. Manuscript review invitations are sent separately.",
      "If you have questions, contact the editorial administration.",
    ],
    signOff: "SYSTEM" as const,
  };
}
