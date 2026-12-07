import { renderJournalEmail } from "./email-template";

export type ReviewExtensionDecisionEmailInput = {
  journal: { name: string; shortName: string };
  manuscriptReference: string;
  manuscriptTitle: string;
  approved: boolean;
  dueDate: string | null;
  decisionNote?: string;
};

export function buildReviewExtensionDecisionEmail(
  input: ReviewExtensionDecisionEmailInput,
) {
  const outcome = input.approved ? "approved" : "rejected";
  const title = `Review deadline extension ${outcome} - ${input.manuscriptReference}`;
  const note = input.decisionNote?.trim();

  const rendered = renderJournalEmail({
    category: "REVIEWER",
    journal: input.journal,
    recipientName: "Reviewer",
    title: input.approved
      ? "Review deadline extension approved"
      : "Review deadline extension request not approved",
    preheader: title,
    intro: input.approved
      ? "Your request to extend the review deadline for the following manuscript has been approved."
      : "Your request to extend the review deadline for the following manuscript has not been approved.",
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      ...(input.dueDate
        ? [
            `${input.approved ? "New review deadline" : "Current review deadline"}: ${input.dueDate}`,
          ]
        : []),
      ...(note ? [`Handling Editor's decision note: ${note}`] : []),
      input.approved
        ? "Please submit your review report through your Reviewer workspace by the new deadline."
        : "Your review deadline has not changed. Please access your Reviewer workspace to check the assignment and its current deadline.",
    ],
    signOff: "EDITORIAL",
  });

  return {
    title,
    body: rendered.text,
    htmlBody: rendered.html,
  };
}
