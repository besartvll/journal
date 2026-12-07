import { renderJournalEmail } from "./email-template";

export type ReviewerSelfWithdrawalEmailInput = {
  journal: { name: string; shortName: string };
  reviewerName: string;
  manuscriptReference: string;
  manuscriptTitle: string;
  reasonCategory: string;
  comment: string;
  returnedToReviewerSelection: boolean;
};

export function buildReviewerSelfWithdrawalEmail(
  input: ReviewerSelfWithdrawalEmailInput,
) {
  const title = `Reviewer Withdrew from Review - Manuscript ${input.manuscriptReference}`;

  const rendered = renderJournalEmail({
    category: "EDITORIAL",
    journal: input.journal,
    recipientName: "Handling Editor",
    title: "Reviewer withdrew from the assignment",
    preheader: title,
    intro: `${input.reviewerName} has withdrawn from the review of manuscript ${input.manuscriptReference} after previously accepting the assignment.`,
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      `Reason category: ${input.reasonCategory}`,
      "Reviewer explanation:",
      input.comment,
      input.returnedToReviewerSelection
        ? "The manuscript has been returned to Reviewer Selection because the number of active Reviewer assignments is now below the required review count."
        : "Please review the current Reviewer assignments and determine whether a replacement Reviewer is required.",
    ],
    signOff: "EDITORIAL",
  });

  return {
    title,
    body: rendered.text,
    htmlBody: rendered.html,
  };
}
