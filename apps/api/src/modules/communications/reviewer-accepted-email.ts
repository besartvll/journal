import { renderJournalEmail } from "./email-template";

export type ReviewerAcceptedEmailInput = {
  journal: { name: string; shortName: string };
  reviewerName: string;
  manuscriptReference: string;
  roundNumber: number;
  reviewDueDate: string | null;
};

export function buildReviewerAcceptedEmail(input: ReviewerAcceptedEmailInput) {
  const title = `Reviewer Response - Manuscript ${input.manuscriptReference}`;

  const rendered = renderJournalEmail({
    category: "EDITORIAL",
    journal: input.journal,
    recipientName: "Handling Editor",
    title: "Reviewer accepted the invitation",
    preheader: title,
    intro: `${input.reviewerName} has accepted the invitation to review manuscript ${input.manuscriptReference}.`,
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Review Round: ${input.roundNumber}`,
      ...(input.reviewDueDate
        ? [`Review deadline: ${input.reviewDueDate}`]
        : []),
      "The reviewer may now proceed with the peer-review assignment according to the review deadline shown in the system.",
      "Please access your Handling Editor workspace to monitor the reviewer assignments and progress of this review round.",
    ],
    signOff: "EDITORIAL",
  });

  return {
    title,
    body: rendered.text,
    htmlBody: rendered.html,
  };
}
