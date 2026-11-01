import { renderJournalEmail } from "./email-template";

export type ReReviewAssignmentEmailInput = {
  journal: { name: string; shortName: string };
  manuscriptReference: string;
  manuscriptTitle: string;
  versionCode?: string;
  roundNumber: number;
  dueDate?: string;
  includeThanks?: boolean;
};

export function buildReReviewAssignmentEmail(
  input: ReReviewAssignmentEmailInput,
) {
  const title = `Revised Manuscript Ready for Re-review - ${input.manuscriptReference}`;

  const rendered = renderJournalEmail({
    category: "REVIEWER",
    journal: input.journal,
    recipientName: "Reviewer",
    title: "Revised manuscript ready for re-review",
    preheader: title,
    intro: `A revised version of "${input.manuscriptTitle}" has been submitted and is ready for your re-review.`,
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      ...(input.versionCode ? [`Version: ${input.versionCode}`] : []),
      `Review Round: ${input.roundNumber}`,
      ...(input.dueDate ? [`Review deadline: ${input.dueDate}`] : []),
      "As a reviewer of the previous version, you have been assigned to evaluate the revised manuscript in this review round.",
      "Please access your Reviewer workspace to review the revised version, consider the authors' responses to the previous comments, and submit your updated review report" +
        (input.dueDate ? " by the deadline indicated above." : "."),
      ...(input.includeThanks
        ? [
            "Thank you for your continued contribution to the peer-review process.",
          ]
        : []),
    ],
    signOff: "EDITORIAL",
  });

  return {
    title,
    body: rendered.text,
    htmlBody: rendered.html,
  };
}
