import { buildAccountStatusEmail } from "../users/account-status-email";
import { buildReviewerRoleAssignedEmail } from "../communications/reviewer-role-assigned-email";
import { buildRoleChangedEmail } from "../communications/role-changed-email";
import { buildAccountSecurityEmail } from "../communications/account-security-email";
import { buildPublicationNotificationEmail } from "../communications/publication-notification-email";
import { buildPublicationPreparationEmail } from "../communications/publication-preparation-email";
import { buildProofReadyEmail } from "../communications/proof-ready-email";
import { buildEditorialRecommendationEmail } from "../communications/editorial-recommendation-email";
import { buildReviewExtensionDecisionEmail } from "../communications/review-extension-decision-email";
import { buildReviewExtensionRequestedEmail } from "../communications/review-extension-requested-email";
import { buildReviewerAcceptedEmail } from "../communications/reviewer-accepted-email";
import { buildInvitationDeadlineExtendedEmail } from "../communications/invitation-deadline-extended-email";
import { buildReviewerSelfWithdrawalEmail } from "../communications/reviewer-self-withdrawal-email";
import { buildReviewerAssignmentWithdrawnEmail } from "../communications/reviewer-assignment-withdrawn-email";
import { buildReviewReceivedEmail } from "../communications/review-received-email";
import { buildHandlingEditorReassignmentEmail } from "../communications/handling-editor-reassignment-email";
import { buildReviewerSelectionRequiredEmail } from "../communications/reviewer-selection-required-email";
import { buildReReviewAssignmentEmail } from "../communications/re-review-assignment-email";
import { buildReviewerInvitationEmail } from "../communications/reviewer-invitation-email";
import { buildReviewDeadlineReminderEmail } from "../communications/review-deadline-reminder-email";
import { buildReviewerReminderEmail } from "../communications/reviewer-reminder-email";
import { buildRevisionSubmittedEmail } from "../communications/revision-submitted-email";
import { buildFinalDecisionEmail } from "../communications/final-decision-email";
import { buildRevisionRequestedEmail } from "../communications/revision-requested-email";
import { buildSubmissionAcknowledgement } from "../communications/submission-acknowledgement";
import {
  COMMUNICATION_TYPES,
  type EmailCategory,
} from "../communications/email-classification";
import { renderJournalEmail } from "../communications/email-template";

type Preview = {
  subject: string;
  text: string;
  html: string;
  htmlKind: "SHARED_TEMPLATE" | "GENERATED_FROM_TEXT";
  basis: string;
};

export type EmailTemplateEntry = {
  id: string;
  name: string;
  category: EmailCategory;
  declaredType: string | null;
  communicationType: string;
  status: "IMPLEMENTED" | "DECLARED_UNVERIFIED";
  recipient: string;
  purpose: string;
  process: string;
  source: string;
  limitation: string;
  preview: Preview | null;
};

const source = (path: string) => `apps/api/src/modules/${path}`;
const basis =
  "Read-only source snapshot. Dynamic values are visible placeholders; no production records are used.";

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character]!,
  );
}

function textPreview(subject: string, text: string): Preview {
  return {
    subject,
    text,
    html: `<p>${escapeHtml(text).replace(/\n/g, "<br />")}</p>`,
    htmlKind: "GENERATED_FROM_TEXT",
    basis,
  };
}

const registration = renderJournalEmail({
  category: "ACCOUNT",
  recipientName: "[Recipient name]",
  title: "Verify your email address",
  preheader: "Verify your email address - ILIRIAS Management System",
  intro: "Thank you for creating an account with ILIRIAS Management System.",
  paragraphs: [
    "To complete your registration and activate your account, please verify your email address by clicking the button below.",
    "This verification link will remain valid for 24 hours.",
  ],
  action: { label: "Verify Email Address", url: "[Verification link removed]" },
  noticeTitle: "Security notice",
  notice:
    "If you did not create this account, you may safely ignore this email. Please do not forward this message or share the verification link with others.",
  signOff: "SYSTEM",
});

function implemented(
  id: string,
  name: string,
  category: EmailCategory,
  declaredType: string | null,
  communicationType: string,
  recipient: string,
  purpose: string,
  process: string,
  file: string,
  preview: Preview | null = null,
  limitation = "",
): EmailTemplateEntry {
  return {
    id,
    name,
    category,
    declaredType,
    communicationType,
    status: "IMPLEMENTED",
    recipient,
    purpose,
    process,
    source: source(file),
    preview,
    limitation,
  };
}

const entries: EmailTemplateEntry[] = [
  implemented(
    "verification-registration",
    "Email Verification - Registration",
    "ACCOUNT",
    "EMAIL_VERIFICATION",
    "EMAIL_VERIFICATION",
    "Registered user",
    "Verify the account email address.",
    "Account registration",
    "auth/auth.service.ts",
    {
      subject: "Verify your email address - ILIRIAS Management System",
      text: registration.text,
      html: registration.html.replace(/\s+href="[^"]*"/g, ""),
      htmlKind: "SHARED_TEMPLATE",
      basis,
    },
    "",
  ),
  implemented(
    "verification-resend",
    "Email Verification - Resend",
    "ACCOUNT",
    "EMAIL_VERIFICATION",
    "EMAIL_VERIFICATION",
    "Registered user",
    "Resend account verification.",
    "Account verification",
    "auth/auth.service.ts",
    {
      subject: "Verify your email address - ILIRIAS Management System",
      ...(() => {
        const rendered = renderJournalEmail({
          category: "ACCOUNT",
          recipientName: "[Recipient name]",
          title: "Verify your email address",
          preheader: "Verify your email address - ILIRIAS Management System",
          intro:
            "You requested a new email verification link for your ILIRIAS Management System account.",
          paragraphs: [
            "To complete your registration and activate your account, please verify your email address by clicking the button below.",
            "This verification link will remain valid for 24 hours.",
          ],
          action: {
            label: "Verify Email Address",
            url: "[Verification link removed]",
          },
          noticeTitle: "Security notice",
          notice:
            "If you did not request this email, you may safely ignore it. Please do not forward this message or share the verification link with others.",
          signOff: "SYSTEM",
        });
        return {
          text: rendered.text,
          html: rendered.html.replace(/\s+href="[^"]*"/g, ""),
        };
      })(),
      htmlKind: "SHARED_TEMPLATE",
      basis,
    },
  ),
  implemented(
    "password-reset",
    "Password Reset",
    "ACCOUNT",
    "PASSWORD_RESET",
    "PASSWORD_RESET",
    "Account holder",
    "Provide password reset instructions.",
    "Account recovery",
    "auth/auth.service.ts",
    {
      subject: "Reset your password - ILIRIAS Management System",
      ...(() => {
        const rendered = renderJournalEmail({
          category: "ACCOUNT",
          recipientName: "[Recipient name]",
          title: "Reset your password",
          preheader: "Reset your password - ILIRIAS Management System",
          intro:
            "We received a request to reset the password for your ILIRIAS Management System account.",
          paragraphs: [
            "To choose a new password, click the button below.",
            "This password reset link will remain valid for 30 minutes.",
          ],
          action: {
            label: "Reset Password",
            url: "[Reset link removed]",
          },
          noticeTitle: "Security notice",
          notice:
            "If you did not request a password reset, you may safely ignore this email. Your password will remain unchanged unless you complete the reset process. Please do not forward this message or share the reset link with others.",
          signOff: "SYSTEM",
        });
        return {
          text: rendered.text,
          html: rendered.html.replace(/\s+href="[^"]*"/g, ""),
        };
      })(),
      htmlKind: "SHARED_TEMPLATE",
      basis,
    },
  ),
  implemented(
    "submission-acknowledgement",
    "Submission Acknowledgement",
    "AUTHOR",
    "SUBMISSION_RECEIVED",
    "Submission Acknowledgement",
    "Corresponding author; co-authors in CC",
    "Record acknowledgement after final submission.",
    "Final manuscript submission",
    "manuscripts/manuscripts.service.ts",
    {
      ...buildSubmissionAcknowledgement({
        journal: {
          name: "[Journal name]",
          shortName: "[Journal abbreviation]",
        },
        recipientName: "[Recipient name]",
        manuscriptReference: "[Manuscript ID]",
        manuscriptTitle: "[Manuscript title]",
      }),
      htmlKind: "SHARED_TEMPLATE",
      basis,
    },
    "",
  ),
  implemented(
    "final-decision",
    "Final Decision",
    "AUTHOR",
    "DECISION_LETTER",
    "Final Decision",
    "Corresponding author; co-authors in CC",
    "Communicate the final editorial decision and decision letter.",
    "Editorial decision",
    "decisions/decisions.service.ts",
    {
      ...buildFinalDecisionEmail({
        journal: {
          name: "[Journal name]",
          shortName: "[Journal abbreviation]",
        },
        recipientName: "[Recipient name]",
        subject: "Final Decision - [Manuscript ID]",
        body: [
          "Final Editorial Decision: [Decision label]",
          "",
          "Decision Letter",
          "[Editor-supplied decision letter]",
        ].join("\n"),
      }),
      htmlKind: "SHARED_TEMPLATE",
      basis,
    },
    "Base structure only. Revision decisions can also include a due date and the existing revision instructions; those conditional sections are not shown in this preview.",
  ),
  implemented(
    "revision-submitted",
    "Revision Submitted",
    "EDITORIAL",
    "REVISION_SUBMITTED",
    "Revision Submitted",
    "Handling Editor, or journal contact fallback",
    "Notify the editor that a revised version has been submitted.",
    "Revision submission",
    "revisions/revisions.service.ts",
    {
      ...buildRevisionSubmittedEmail({
        journal: {
          name: "[Journal name]",
          shortName: "[Journal abbreviation]",
        },
        manuscriptReference: "[Manuscript ID]",
        manuscriptTitle: "[Manuscript title]",
        versionCode: "[Version code]",
        versionNumber: 2,
        status: "REVIEWER_SELECTION",
      }),
      htmlKind: "SHARED_TEMPLATE",
      basis:
        basis +
        " This preview shows the reviewer-selection variant and a synthetic version number.",
    },
  ),
  implemented(
    "reviewer-reminder",
    "Reviewer Reminder",
    "REVIEWER",
    "REVIEW_REMINDER",
    "Reviewer Reminder",
    "Reviewer",
    "Remind the reviewer of the review due date.",
    "Reminder execution",
    "reminders/reminders.service.ts",
    {
      ...buildReviewerReminderEmail({
        journal: {
          name: "[Journal name]",
          shortName: "[Journal abbreviation]",
        },
        recipientName: "[Reviewer name]",
        manuscriptReference: "[Manuscript ID]",
        manuscriptTitle: "[Manuscript title]",
        dueDate: "[YYYY-MM-DD]",
      }),
      htmlKind: "SHARED_TEMPLATE",
      basis,
    },
  ),
  implemented(
    "review-deadline-reminder",
    "Review Deadline Reminder",
    "REVIEWER",
    "REVIEW_REMINDER",
    "Review Deadline Reminder",
    "Reviewer",
    "Notify the reviewer of an approaching review deadline.",
    "Scheduled deadline reminder",
    "reminders/review-deadline-reminder.processor.ts",
    {
      ...buildReviewDeadlineReminderEmail({
        journal: {
          name: "[Journal name]",
          shortName: "[Journal abbreviation]",
        },
        recipientName: "[Reviewer name]",
        manuscriptReference: "[Manuscript ID]",
        manuscriptTitle: "[Manuscript title]",
        dueDate: "[Review deadline]",
      }),
      htmlKind: "SHARED_TEMPLATE",
      basis,
    },
  ),
];

function reviewExtensionDecisionPreview(approved: boolean): Preview {
  const rendered = buildReviewExtensionDecisionEmail({
    journal: { name: "[Journal name]", shortName: "[Journal abbreviation]" },
    manuscriptReference: "[Manuscript ID]",
    manuscriptTitle: "[Manuscript title]",
    approved,
    dueDate: approved
      ? "[Approved review deadline]"
      : "[Current review deadline]",
    decisionNote: "[Handling Editor-supplied decision note]",
  });

  return {
    subject: rendered.title,
    text: rendered.body,
    html: rendered.htmlBody,
    htmlKind: "SHARED_TEMPLATE",
    basis: basis + " This preview includes the optional decision note.",
  };
}

function reviewExtensionRequestedPreview(): Preview {
  const rendered = buildReviewExtensionRequestedEmail({
    journal: { name: "[Journal name]", shortName: "[Journal abbreviation]" },
    reviewerName: "[Reviewer name]",
    manuscriptReference: "[Manuscript ID]",
    manuscriptTitle: "[Manuscript title]",
    currentDueDate: "[Current review deadline]",
    requestedDueDate: "[Requested review deadline]",
    reason: "[Reviewer-supplied extension reason]",
  });

  return {
    subject: rendered.title,
    text: rendered.body,
    html: rendered.htmlBody,
    htmlKind: "SHARED_TEMPLATE",
    basis,
  };
}

function reviewerAcceptedPreview(): Preview {
  const rendered = buildReviewerAcceptedEmail({
    journal: { name: "[Journal name]", shortName: "[Journal abbreviation]" },
    reviewerName: "[Reviewer name]",
    manuscriptReference: "[Manuscript ID]",
    roundNumber: 2,
    reviewDueDate: "[Review deadline]",
  });

  return {
    subject: rendered.title,
    text: rendered.body,
    html: rendered.htmlBody,
    htmlKind: "SHARED_TEMPLATE",
    basis: basis + " The review round number is a synthetic example.",
  };
}

function invitationDeadlineExtendedPreview(): Preview {
  const rendered = buildInvitationDeadlineExtendedEmail({
    journal: { name: "[Journal name]", shortName: "[Journal abbreviation]" },
    recipientName: "[Reviewer name]",
    manuscriptReference: "[Manuscript ID]",
    manuscriptTitle: "[Manuscript title]",
    responseDueDate: "[New invitation response deadline]",
  });

  return {
    subject: rendered.title,
    text: rendered.body,
    html: rendered.htmlBody,
    htmlKind: "SHARED_TEMPLATE",
    basis,
  };
}

function reviewerSelfWithdrawalPreview(): Preview {
  const rendered = buildReviewerSelfWithdrawalEmail({
    journal: { name: "[Journal name]", shortName: "[Journal abbreviation]" },
    reviewerName: "[Reviewer name]",
    manuscriptReference: "[Manuscript ID]",
    manuscriptTitle: "[Manuscript title]",
    reasonCategory: "[Withdrawal reason category]",
    comment: "[Reviewer-supplied explanation]",
    returnedToReviewerSelection: true,
  });

  return {
    subject: rendered.title,
    text: rendered.body,
    html: rendered.htmlBody,
    htmlKind: "SHARED_TEMPLATE",
    basis:
      basis + " This preview shows the return-to-Reviewer-Selection variant.",
  };
}

function reviewerAssignmentWithdrawnPreview(): Preview {
  const rendered = buildReviewerAssignmentWithdrawnEmail({
    journal: { name: "[Journal name]", shortName: "[Journal abbreviation]" },
    recipientName: "[Reviewer name]",
    manuscriptReference: "[Manuscript ID]",
    manuscriptTitle: "[Manuscript title]",
    reason: "[Handling Editor-supplied withdrawal reason]",
  });

  return {
    subject: rendered.title,
    text: rendered.body,
    html: rendered.htmlBody,
    htmlKind: "SHARED_TEMPLATE",
    basis,
  };
}

function reviewReceivedPreview(): Preview {
  const rendered = buildReviewReceivedEmail({
    journal: { name: "[Journal name]", shortName: "[Journal abbreviation]" },
    manuscriptReference: "[Manuscript ID]",
    manuscriptTitle: "[Manuscript title]",
    versionCode: "[Version code]",
    roundNumber: 2,
  });

  return {
    subject: rendered.title,
    text: rendered.body,
    html: rendered.htmlBody,
    htmlKind: "SHARED_TEMPLATE",
    basis: basis + " The review round number is a synthetic example.",
  };
}

function handlingEditorReassignmentPreview(): Preview {
  const rendered = buildHandlingEditorReassignmentEmail({
    journal: { name: "[Journal name]", shortName: "[Journal abbreviation]" },
    recipientName: "[Handling Editor name]",
    manuscriptReference: "[Manuscript ID]",
    manuscriptTitle: "[Manuscript title]",
    reason: "[Editor-supplied reassignment reason]",
  });

  return {
    subject: rendered.title,
    text: rendered.body,
    html: rendered.htmlBody,
    htmlKind: "SHARED_TEMPLATE",
    basis,
  };
}

function reviewerSelectionRequiredPreview(): Preview {
  const rendered = buildReviewerSelectionRequiredEmail({
    journal: { name: "[Journal name]", shortName: "[Journal abbreviation]" },
    manuscriptReference: "[Manuscript ID]",
    manuscriptTitle: "[Manuscript title]",
    versionCode: "[Version code]",
    roundNumber: 2,
    continuedReviewerCount: 1,
    requiredReviewCount: 2,
  });

  return {
    subject: rendered.title,
    text: rendered.body,
    html: rendered.htmlBody,
    htmlKind: "SHARED_TEMPLATE",
    basis: basis + " Review round and reviewer counts are synthetic examples.",
  };
}

function reReviewAssignmentPreview(): Preview {
  const rendered = buildReReviewAssignmentEmail({
    journal: { name: "[Journal name]", shortName: "[Journal abbreviation]" },
    manuscriptReference: "[Manuscript ID]",
    manuscriptTitle: "[Manuscript title]",
    versionCode: "[Version code]",
    roundNumber: 2,
    dueDate: "[Review deadline]",
  });

  return {
    subject: rendered.title,
    text: rendered.body,
    html: rendered.htmlBody,
    htmlKind: "SHARED_TEMPLATE",
    basis:
      basis +
      " This preview shows the automatic continuity variant with a synthetic review round number. Other paths omit the version code or deadline.",
  };
}

function reviewerInvitationPreview(): Preview {
  const rendered = buildReviewerInvitationEmail({
    journal: { name: "[Journal name]", shortName: "[Journal abbreviation]" },
    recipientName: "[Reviewer name]",
    manuscriptReference: "[Manuscript ID]",
    manuscriptTitle: "[Manuscript title]",
    responseDueDate: "[Invitation response deadline]",
  });
  return {
    subject: rendered.title,
    text: rendered.body,
    html: rendered.htmlBody,
    htmlKind: "SHARED_TEMPLATE",
    basis,
  };
}
const workflowDefinitions: Array<
  [string, string, EmailCategory, string | null, string, string, string]
> = [
  [
    "reviewer_invited",
    "Reviewer Invitation",
    "REVIEWER",
    "REVIEWER_INVITATION",
    "Reviewer",
    "Invite a reviewer to evaluate a manuscript.",
    "reviewer-assignments/reviewer-assignments.service.ts",
  ],
  [
    "reviewer_re_review_assigned",
    "Re-review Assignment",
    "REVIEWER",
    null,
    "Reviewer",
    "Notify a continuing reviewer about a revised manuscript.",
    "editor-assignments/review-rounds.service.ts",
  ],
  [
    "reviewer_selection_required",
    "Reviewer Selection Required",
    "EDITORIAL",
    null,
    "Handling Editor",
    "Request additional reviewers for a revision round.",
    "editor-assignments/review-rounds.service.ts",
  ],
  [
    "replace_handling_editor",
    "Handling Editor Reassignment",
    "EDITORIAL",
    "EDITOR_ASSIGNMENT",
    "Handling Editor",
    "Communicate a Handling Editor reassignment.",
    "editor-assignments/editor-assignments.service.ts",
  ],
  [
    "review_received",
    "Review Received",
    "EDITORIAL",
    "REVIEW_RECEIVED",
    "Handling Editor",
    "Notify the editor that a final review report is available.",
    "operations/review-reports.service.ts",
  ],
  [
    "reviewer_assignment_withdrawn",
    "Reviewer Assignment Withdrawn",
    "REVIEWER",
    "REVIEWER_ASSIGNMENT_WITHDRAWN",
    "Reviewer, when notification is enabled",
    "Notify the reviewer of assignment withdrawal.",
    "reviewer-assignments/reviewer-assignments.service.ts",
  ],
  [
    "reviewer_self_withdrawn",
    "Reviewer Self-withdrawal",
    "EDITORIAL",
    null,
    "Handling Editor, when available",
    "Notify the editor of a reviewer withdrawal.",
    "reviewer-assignments/reviewer-assignments.service.ts",
  ],
  [
    "reviewer_replaced",
    "Replacement Reviewer Invitation",
    "REVIEWER",
    "REVIEWER_INVITATION",
    "Replacement reviewer",
    "Invite a replacement reviewer.",
    "reviewer-assignments/reviewer-assignments.service.ts",
  ],
  [
    "reviewer_invitation_deadline_extended",
    "Invitation Deadline Extended",
    "REVIEWER",
    null,
    "Reviewer",
    "Communicate an extended invitation response deadline.",
    "reviewer-assignments/reviewer-assignments.service.ts",
  ],
  [
    "reviewer_accepted",
    "Reviewer Response - Accepted",
    "EDITORIAL",
    null,
    "Handling Editor, when available",
    "Communicate reviewer acceptance.",
    "reviewer-assignments/reviewer-assignments.service.ts",
  ],
  [
    "review_deadline_extension_requested",
    "Review Extension Requested",
    "EDITORIAL",
    null,
    "Handling Editor, when available",
    "Communicate a requested review deadline extension.",
    "reviewer-assignments/reviewer-assignments.service.ts",
  ],
  [
    "review_deadline_extension_approved",
    "Review Extension Approved",
    "REVIEWER",
    null,
    "Reviewer with a linked user account",
    "Communicate approval of a deadline extension.",
    "reviewer-assignments/reviewer-assignments.service.ts",
  ],
  [
    "review_deadline_extension_rejected",
    "Review Extension Rejected",
    "REVIEWER",
    null,
    "Reviewer with a linked user account",
    "Communicate rejection of a deadline extension.",
    "reviewer-assignments/reviewer-assignments.service.ts",
  ],
];

for (const [
  action,
  name,
  category,
  declaredType,
  recipient,
  purpose,
  file,
] of workflowDefinitions) {
  entries.push(
    implemented(
      action,
      name,
      category,
      declaredType,
      `workflow.${action}`,
      recipient,
      purpose,
      "Editorial workflow event",
      file,
      action === "reviewer_invited" || action === "reviewer_replaced"
        ? reviewerInvitationPreview()
        : action === "reviewer_re_review_assigned"
          ? reReviewAssignmentPreview()
          : action === "reviewer_selection_required"
            ? reviewerSelectionRequiredPreview()
            : action === "replace_handling_editor"
              ? handlingEditorReassignmentPreview()
              : action === "review_received"
                ? reviewReceivedPreview()
                : action === "reviewer_assignment_withdrawn"
                  ? reviewerAssignmentWithdrawnPreview()
                  : action === "reviewer_self_withdrawn"
                    ? reviewerSelfWithdrawalPreview()
                    : action === "reviewer_invitation_deadline_extended"
                      ? invitationDeadlineExtendedPreview()
                      : action === "reviewer_accepted"
                        ? reviewerAcceptedPreview()
                        : action === "review_deadline_extension_requested"
                          ? reviewExtensionRequestedPreview()
                          : action === "review_deadline_extension_approved"
                            ? reviewExtensionDecisionPreview(true)
                            : action === "review_deadline_extension_rejected"
                              ? reviewExtensionDecisionPreview(false)
                              : null,
      action === "reviewer_replaced"
        ? "Uses the shared reviewer invitation renderer. Draft preselection replacement does not send an email; the internal replacement reason is not included in the invitation."
        : action === "reviewer_invited"
          ? ""
          : action === "review_deadline_extension_approved" ||
              action === "review_deadline_extension_rejected"
            ? "Recorded for reviewers with a linked user account. The decision note is optional. Approval updates the review deadline; rejection leaves it unchanged."
            : action === "review_deadline_extension_requested"
              ? "Recorded when a Handling Editor is available. The requested date is pending approval; submitting the request does not change the current deadline."
              : action === "reviewer_accepted"
                ? "Recorded after invitation acceptance when a Handling Editor is available. The review deadline is calculated from the acceptance date using the journal review period."
                : action === "reviewer_invitation_deadline_extended"
                  ? "Communicates the updated invitation response deadline; this is not a review-report deadline extension."
                  : action === "reviewer_self_withdrawn"
                    ? "Recorded when a Handling Editor is available. The final instruction depends on whether the manuscript returned to Reviewer Selection."
                    : action === "reviewer_assignment_withdrawn"
                      ? "Recorded when the reviewer has an email address. Includes the Handling Editor-supplied withdrawal reason."
                      : action === "review_received"
                        ? "Recorded after final report submission when a Handling Editor is available. Draft saves do not send this notification."
                        : action === "replace_handling_editor"
                          ? "Sent to the newly assigned Handling Editor. The reason is included when supplied. Initial Handling Editor assignment uses a separate workflow transition."
                          : action === "reviewer_selection_required"
                            ? "Recorded when continuing reviewers are insufficient and a Handling Editor is available."
                            : action === "reviewer_re_review_assigned"
                              ? "The shared renderer is used by automatic continuity, Handling Editor confirmation, and continuing-reviewer selection. This preview shows automatic continuity; the other paths contain different optional details. Email is recorded only when recipients include an email address."
                              : "The email recording path is confirmed. A complete source-derived preview for this variant has not yet been verified. Email is recorded only when recipients include an email address.",
    ),
  );
}

function declaredCategory(type: string): EmailCategory {
  if (/^(EMAIL_VERIFICATION|PASSWORD_RESET|ACCOUNT_|ROLE_)/.test(type))
    return "ACCOUNT";
  if (/^(SUBMISSION_|REVISION_|DECISION_)/.test(type)) return "AUTHOR";
  if (/^(REVIEWER_|REVIEW_)/.test(type)) return "REVIEWER";
  if (/^(PROOF_|PUBLICATION_)/.test(type)) return "PRODUCTION";
  return "EDITORIAL";
}

entries.push(
  implemented(
    "declared-revision_requested",
    "Revision Requested",
    "AUTHOR",
    "REVISION_REQUESTED",
    "Final Decision",
    "Corresponding author, or journal contact fallback; co-authors in CC",
    "Communicate a Minor Revision or Major Revision decision and revision instructions.",
    "Final editorial decision requiring revision",
    "decisions/decisions.service.ts",
    {
      ...buildRevisionRequestedEmail({
        journal: {
          name: "[Journal name]",
          shortName: "[Journal abbreviation]",
        },
        recipientName: "[Corresponding author name]",
        subject: "Final Decision - [Manuscript ID]",
        manuscriptReference: "[Manuscript ID]",
        manuscriptTitle: "[Manuscript title]",
        revisionType: "Major revision",
        dueDate: "[Revision deadline]",
        decisionLetter: "[Editor-supplied decision letter]",
      }),
      htmlKind: "SHARED_TEMPLATE",
      basis: basis + " This preview shows the Major Revision variant.",
    },
    "Implemented as the Minor/Major Revision variant of Final Decision. The recorded communication type and subject remain Final Decision. This entry does not send an additional email.",
  ),
);

entries.push(
  implemented(
    "declared-editorial_recommendation",
    "Editorial Recommendation",
    "EDITORIAL",
    "EDITORIAL_RECOMMENDATION",
    "workflow.recommend_editorial_decision",
    "Active Managing Editors assigned to this journal or globally",
    "Notify Managing Editors that the Handling Editor submitted an editorial recommendation.",
    "Editorial recommendation after completion of peer review",
    "operations/editorial-recommendations.service.ts",
    {
      ...(() => {
        const email = buildEditorialRecommendationEmail({
          journal: {
            name: "[Journal name]",
            shortName: "[Journal abbreviation]",
          },
          manuscriptReference: "[Manuscript ID]",
          manuscriptTitle: "[Manuscript title]",
          roundNumber: 2,
          recommendation: "MINOR_REVISION",
          rationale: "[Handling Editor rationale]",
        });
        return {
          subject: email.title,
          text: email.body,
          html: email.htmlBody,
        };
      })(),
      htmlKind: "SHARED_TEMPLATE",
      basis:
        basis +
        " This preview uses Minor Revision and a synthetic review round.",
    },
    "Sent through the existing workflow transition to active Managing Editors. This is an editorial recommendation, not the final decision sent to authors.",
  ),
);

entries.push(
  implemented(
    "declared-proof_ready",
    "Proof Ready",
    "PRODUCTION",
    "PROOF_READY",
    "workflow.send_proofs",
    "Manuscript authors with email addresses",
    "Notify authors that a production proof is available for review.",
    "Initial or corrected proof dispatch",
    "operations/production.service.ts",
    {
      ...(() => {
        const email = buildProofReadyEmail({
          journal: {
            name: "[Journal name]",
            shortName: "[Journal abbreviation]",
          },
          subject: "Proof Available for Author Review - [Manuscript ID]",
          correctedProof: false,
          managingEditorName: "[Managing Editor name]",
          body: [
            "Dear Author(s),",
            "",
            "The production proof of your manuscript is now available for your review.",
            "",
            "Manuscript ID: [Manuscript ID]",
            "Title: [Manuscript title]",
            "",
            "Please access your Author workspace and carefully review the proof.",
            "",
            "You may either approve the proof for publication or request production corrections. If corrections are required, you may provide correction notes, upload an annotated PDF, or both.",
            "",
            "At this stage, corrections should normally be limited to production-related issues rather than substantive changes to the manuscript.",
            "",
            "Kind regards,",
            "[Managing Editor name]",
            "Managing Editor",
            "[Journal name] ([Journal abbreviation])",
            "Ilirias Research Institute",
          ].join("\n"),
        });
        return { subject: email.title, text: email.body, html: email.htmlBody };
      })(),
      htmlKind: "SHARED_TEMPLATE",
      basis: basis + " This preview shows the initial proof variant.",
    },
    "Uses the existing SEND_PROOFS transition. Corrected proof dispatch uses its corresponding title and introduction. No review deadline is invented.",
  ),
);

entries.push(
  implemented(
    "declared-publication_preparation",
    "Publication Preparation",
    "PRODUCTION",
    "PUBLICATION_PREPARATION",
    "workflow.start_copyediting",
    "Manuscript authors with email addresses",
    "Notify authors that the accepted manuscript has entered production and copyediting.",
    "Production initialization after acceptance",
    "operations/production.service.ts",
    {
      ...(() => {
        const email = buildPublicationPreparationEmail({
          journal: {
            name: "[Journal name]",
            shortName: "[Journal abbreviation]",
          },
          manuscriptReference: "[Manuscript ID]",
          manuscriptTitle: "[Manuscript title]",
          versionCode: "[Accepted version code]",
        });
        return { subject: email.title, text: email.body, html: email.htmlBody };
      })(),
      htmlKind: "SHARED_TEMPLATE",
      basis,
    },
    "Sent when production is initialized through START_COPYEDITING. Proof availability and publication are separate notifications. No publication date is promised.",
  ),
);

entries.push(
  implemented(
    "declared-publication_notification",
    "Publication Notification",
    "PRODUCTION",
    "PUBLICATION_NOTIFICATION",
    "workflow.publish_manuscript",
    "Manuscript authors with email addresses",
    "Notify authors that their manuscript has been published.",
    "Completed manuscript publication",
    "operations/production.service.ts",
    {
      ...(() => {
        const email = buildPublicationNotificationEmail({
          journal: {
            name: "[Journal name]",
            shortName: "[Journal abbreviation]",
          },
          manuscriptReference: "[Manuscript ID]",
          manuscriptTitle: "[Manuscript title]",
          publicationDate: "[Publication date]",
          doi: "[DOI]",
          pageRange: "[Page range]",
          publicUrl: "[Article URL removed]",
        });
        return { subject: email.title, text: email.body, html: email.htmlBody };
      })(),
      htmlKind: "SHARED_TEMPLATE",
      basis,
    },
    "Recorded within the publication transaction and queued after commit. DOI, pages and public URL appear only when available. This source is the individual manuscript publication path.",
  ),
);

entries.push(
  implemented(
    "declared-account_security",
    "Account Security",
    "ACCOUNT",
    "ACCOUNT_SECURITY",
    "ACCOUNT_SECURITY",
    "The account owner",
    "Confirm a completed password change or password reset.",
    "Successful password update and session revocation",
    "auth/auth.service.ts",
    {
      ...(() => {
        const message = buildAccountSecurityEmail("changed");
        const rendered = renderJournalEmail({
          ...message,
          recipientName: "[Account holder name]",
        });
        return {
          subject: message.subject,
          text: rendered.text,
          html: rendered.html,
        };
      })(),
      htmlKind: "SHARED_TEMPLATE",
      basis,
    },
    "Sent after successful password change or reset. Contains no passwords or reset tokens. Email failure does not roll back the password update; delivery is not guaranteed.",
  ),
);

entries.push(
  implemented(
    "declared-role_changed",
    "Role Changed",
    "ACCOUNT",
    "ROLE_CHANGED",
    "ROLE_CHANGED",
    "The user newly assigned or reactivated in an editorial role",
    "Confirm an editorial role assignment for a journal.",
    "Successful editorial role assignment",
    "journals/journals.service.ts",
    {
      ...(() => {
        const message = buildRoleChangedEmail({
          roleName: "[Role name]",
          journal: {
            name: "[Journal name]",
            shortName: "[Journal abbreviation]",
          },
        });
        const rendered = renderJournalEmail({
          ...message,
          recipientName: "[Recipient name]",
        });
        return {
          subject: message.subject,
          text: rendered.text,
          html: rendered.html,
        };
      })(),
      htmlKind: "SHARED_TEMPLATE",
      basis,
    },
    "Covers Managing Editor, Editor-in-Chief, Handling Editor and Production Editor assignments. No removal notifications. Existing active assignments do not trigger another email. Reviewer application approval is documented separately under Reviewer Role Assigned. Delivery is attempted after commit.",
  ),
);

entries.push(
  implemented(
    "reviewer-role-assigned",
    "Reviewer Role Assigned",
    "ACCOUNT",
    "ROLE_CHANGED",
    "ROLE_CHANGED",
    "The account owner whose Reviewer role is created or reactivated",
    "Confirm Reviewer role activation following application approval.",
    "Successful reviewer application approval",
    "reviewers/reviewer-applications.service.ts",
    {
      ...(() => {
        const message = buildReviewerRoleAssignedEmail({
          name: "[Journal name]",
          shortName: "[Journal abbreviation]",
        });
        const rendered = renderJournalEmail({
          ...message,
          recipientName: "[Recipient name]",
        });
        return {
          subject: message.subject,
          text: rendered.text,
          html: rendered.html,
        };
      })(),
      htmlKind: "SHARED_TEMPLATE",
      basis,
    },
    "Reviewer approval and role assignment apply only to the application journal. Existing active roles do not trigger another email. Notification is attempted after commit.",
  ),
);

entries.push(
  implemented(
    "declared-account_status_changed",
    "Account Status Changed",
    "ACCOUNT",
    "ACCOUNT_STATUS_CHANGED",
    "ACCOUNT_STATUS_CHANGED",
    "The account owner whose active status was changed",
    "Confirm an administrative account deactivation or reactivation.",
    "A successful account status change from the Users administration page",
    "users/account-status.service.ts",
    {
      ...(() => {
        const message = buildAccountStatusEmail(false);
        const rendered = renderJournalEmail({
          ...message,
          recipientName: "[Account holder name]",
        });
        return {
          subject: message.subject,
          text: rendered.text,
          html: rendered.html,
        };
      })(),
      htmlKind: "SHARED_TEMPLATE",
      basis,
    },
    "Requires an active System Administrator. Self-status changes and administrator deactivation are blocked. Deactivation revokes sessions. Unchanged status sends no email. Notification is attempted after commit.",
  ),
);

const mapped = new Set(entries.map((entry) => entry.declaredType));
for (const type of Object.values(COMMUNICATION_TYPES)) {
  if (mapped.has(type)) continue;
  entries.push({
    id: `declared-${type.toLowerCase()}`,
    name: type
      .toLowerCase()
      .split("_")
      .map((word) => word[0].toUpperCase() + word.slice(1))
      .join(" "),
    category: declaredCategory(type),
    declaredType: type,
    communicationType: type,
    status: "DECLARED_UNVERIFIED",
    recipient: "Not verified",
    purpose: "Communication type declared in the classification registry.",
    process: "Not verified",
    source: source("communications/email-classification.ts"),
    limitation:
      "Declaration is confirmed; an implementation and its actual recipients/body have not been verified. This does not establish that the email is absent.",
    preview: null,
  });
}

export function listEmailTemplates(search = "", category = "") {
  const query = search.trim().toLowerCase();
  return entries
    .filter(
      (entry) =>
        (!category || entry.category === category) &&
        (!query ||
          [entry.name, entry.communicationType, entry.declaredType ?? ""].some(
            (value) => value.toLowerCase().includes(query),
          )),
    )
    .map(({ preview, ...entry }) => ({
      ...entry,
      formats: preview ? ["HTML", "TEXT"] : [],
      htmlKind: preview?.htmlKind ?? null,
      previewAvailable: Boolean(preview),
    }));
}

export function findEmailTemplate(id: string) {
  return entries.find((entry) => entry.id === id);
}
