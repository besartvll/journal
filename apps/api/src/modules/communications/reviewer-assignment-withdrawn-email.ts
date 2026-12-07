import { renderJournalEmail } from "./email-template";

export type ReviewerAssignmentWithdrawnEmailInput = {
  journal: { name: string; shortName: string };
  recipientName: string;
  manuscriptReference: string;
  manuscriptTitle: string;
  reason: string;
};

export function buildReviewerAssignmentWithdrawnEmail(
  input: ReviewerAssignmentWithdrawnEmailInput,
) {
  const title = `Reviewer Assignment Withdrawn - Manuscript ${input.manuscriptReference}`;

  const rendered = renderJournalEmail({
    category: "REVIEWER",
    journal: input.journal,
    recipientName: input.recipientName,
    title: "Reviewer assignment withdrawn",
    preheader: title,
    intro:
      "Your reviewer assignment for the following manuscript has been withdrawn by the Handling Editor.",
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      `Reason for withdrawal: ${input.reason}`,
      "No further review action is required for this assignment.",
    ],
    signOff: "EDITORIAL",
  });

  return {
    title,
    body: rendered.text,
    htmlBody: rendered.html,
  };
}
