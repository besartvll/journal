import { renderJournalEmail } from "./email-template";

export type ReviewExtensionRequestedEmailInput = {
  journal: { name: string; shortName: string };
  reviewerName: string;
  manuscriptReference: string;
  manuscriptTitle: string;
  currentDueDate: string;
  requestedDueDate: string;
  reason: string;
};

export function buildReviewExtensionRequestedEmail(
  input: ReviewExtensionRequestedEmailInput,
) {
  const title = `Review deadline extension request - ${input.manuscriptReference}`;

  const rendered = renderJournalEmail({
    category: "EDITORIAL",
    journal: input.journal,
    recipientName: "Handling Editor",
    title: "Review deadline extension requested",
    preheader: title,
    intro: `${input.reviewerName} has requested an extension of the review deadline for the following manuscript.`,
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      `Current review deadline: ${input.currentDueDate}`,
      `Requested review deadline: ${input.requestedDueDate}`,
      `Reason for the request: ${input.reason}`,
      "Please access your Handling Editor workspace to assess the request and approve or reject the deadline extension.",
      "The request is pending a decision. The current review deadline remains in effect unless the extension is approved.",
    ],
    signOff: "EDITORIAL",
  });

  return {
    title,
    body: rendered.text,
    htmlBody: rendered.html,
  };
}
