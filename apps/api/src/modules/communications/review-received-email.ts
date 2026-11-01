import { renderJournalEmail } from "./email-template";

export type ReviewReceivedEmailInput = {
  journal: { name: string; shortName: string };
  manuscriptReference: string;
  manuscriptTitle: string;
  versionCode: string;
  roundNumber: number;
};

export function buildReviewReceivedEmail(input: ReviewReceivedEmailInput) {
  const title = `Review Received - ${input.manuscriptReference}`;

  const rendered = renderJournalEmail({
    category: "EDITORIAL",
    journal: input.journal,
    recipientName: "Handling Editor",
    title: "Peer-review report received",
    preheader: title,
    intro: `A peer-review report has been submitted for the manuscript "${input.manuscriptTitle}".`,
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Version: ${input.versionCode}`,
      `Review Round: ${input.roundNumber}`,
      "The reviewer's report is now available in your Handling Editor workspace for editorial assessment.",
      "Please review the submitted report and, once the review requirements for this round have been satisfied, submit your editorial recommendation to the Managing Editor.",
      "Thank you for overseeing the peer-review process for this manuscript.",
    ],
    signOff: "EDITORIAL",
  });

  return {
    title,
    body: rendered.text,
    htmlBody: rendered.html,
  };
}
