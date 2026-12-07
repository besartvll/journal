import {
  COMMUNICATION_TYPES,
  EMAIL_CATEGORIES,
  SENDER_IDENTITIES,
} from "./email-classification";

export function buildRoleChangedEmail(input: {
  roleName: string;
  journal: { name: string; shortName: string };
}) {
  return {
    category: EMAIL_CATEGORIES.account,
    type: COMMUNICATION_TYPES.roleChanged,
    senderIdentity: SENDER_IDENTITIES.system,
    journal: input.journal,
    subject:
      "Role assignment - " + input.roleName + " - " + input.journal.shortName,
    title: "You have been assigned an editorial role",
    intro:
      "You have been assigned the role of " +
      input.roleName +
      " for " +
      input.journal.name +
      ".",
    paragraphs: [
      "Role: " + input.roleName,
      "Journal: " + input.journal.name,
      "Sign in to ILIRIAS Management System and select the corresponding role and journal workspace.",
      "If you have questions about this assignment, contact the journal administration.",
    ],
    signOff: "SYSTEM" as const,
  };
}
