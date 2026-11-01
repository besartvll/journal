import { renderJournalEmail } from "./email-template";

export function buildReviewerInvitationEmail(input: {
  journal: { name: string; shortName: string };
  recipientName?: string;
  manuscriptReference: string;
  manuscriptTitle: string;
  responseDueDate: string | null;
}) {
  const title = `Review Invitation - Manuscript ${input.manuscriptReference} | ${input.journal.name}`;

  const rendered = renderJournalEmail({
    category: "REVIEWER",
    journal: input.journal,
    recipientName: input.recipientName ?? "Reviewer",
    title: "Invitation to review a manuscript",
    preheader: title,
    intro: `We would like to invite you to review the manuscript entitled "${input.manuscriptTitle}" submitted to ${input.journal.name}.`,
    paragraphs: [
      "Based on your academic expertise and research background, we believe that your evaluation would provide valuable insight into the quality and scientific contribution of this manuscript.",
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      `We kindly ask you to accept or decline this review invitation by ${input.responseDueDate ?? "the deadline shown in your reviewer workspace"}.`,
      "If you accept the invitation, your review deadline will be calculated from the date of acceptance and displayed in your reviewer workspace.",
      "Before accepting the assignment, please confirm that you have no conflict of interest and that you agree to maintain the confidentiality of the manuscript and the peer-review process.",
      "Please access your reviewer account to respond to this invitation and, if accepted, to access the manuscript and submit your review.",
      `Thank you for considering this invitation and for your contribution to the peer-review process of ${input.journal.name}.`,
    ],
    signOff: "EDITORIAL",
  });

  return { title, body: rendered.text, htmlBody: rendered.html };
}
