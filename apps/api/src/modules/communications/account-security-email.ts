import {
  COMMUNICATION_TYPES,
  EMAIL_CATEGORIES,
  SENDER_IDENTITIES,
} from "./email-classification";

export function buildAccountSecurityEmail(event: "changed" | "reset") {
  const verb = event === "reset" ? "reset" : "changed";

  return {
    category: EMAIL_CATEGORIES.account,
    type: COMMUNICATION_TYPES.accountSecurity,
    senderIdentity: SENDER_IDENTITIES.system,
    subject:
      "Account security - Password " + verb + " - ILIRIAS Management System",
    title: "Your password has been " + verb,
    intro:
      "The password for your ILIRIAS Management System account has been " +
      verb +
      " successfully.",
    paragraphs: [
      "Existing sessions have been revoked. Please sign in again using your new password.",
      "This email confirms a completed password update.",
    ],
    noticeTitle: "Did not make this change?",
    notice:
      "If you did not make this change, use the Forgot Password option on the ILIRIAS Management System sign-in page to recover your account and contact the system administrator immediately.",
    signOff: "SYSTEM" as const,
  };
}
