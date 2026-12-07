import {
  COMMUNICATION_TYPES,
  EMAIL_CATEGORIES,
  SENDER_IDENTITIES,
} from "../communications/email-classification";

export function buildAccountStatusEmail(active: boolean) {
  return {
    category: EMAIL_CATEGORIES.account,
    type: COMMUNICATION_TYPES.accountStatusChanged,
    senderIdentity: SENDER_IDENTITIES.system,
    subject:
      "Account " +
      (active ? "reactivated" : "deactivated") +
      " - ILIRIAS Management System",
    title: active
      ? "Your account has been reactivated"
      : "Your account has been deactivated",
    intro: active
      ? "An administrator has reactivated your ILIRIAS Management System account."
      : "An administrator has deactivated your ILIRIAS Management System account.",
    paragraphs: active
      ? [
          "You may sign in again. Your existing journal role assignments remain subject to their own permissions.",
          "Email verification and other security requirements still apply.",
        ]
      : [
          "You can no longer sign in while your account is inactive. Existing sessions have been revoked.",
          "Your submissions and review history have been retained.",
        ],
    noticeTitle: "Questions about this change?",
    notice:
      "Contact the system administrator if you believe this change was made in error.",
    signOff: "SYSTEM" as const,
  };
}
