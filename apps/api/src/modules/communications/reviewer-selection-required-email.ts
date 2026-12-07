import { renderJournalEmail } from "./email-template";

export type ReviewerSelectionRequiredEmailInput = {
  journal: { name: string; shortName: string };
  manuscriptReference: string;
  manuscriptTitle: string;
  versionCode: string;
  roundNumber: number;
  continuedReviewerCount: number;
  requiredReviewCount: number;
};

export function buildReviewerSelectionRequiredEmail(
  input: ReviewerSelectionRequiredEmailInput,
) {
  const remaining = Math.max(
    0,
    input.requiredReviewCount - input.continuedReviewerCount,
  );
  const title = `Reviewer selection required - ${input.manuscriptReference}`;

  const rendered = renderJournalEmail({
    category: "EDITORIAL",
    journal: input.journal,
    recipientName: "Handling Editor",
    title: "Additional reviewer selection required",
    preheader: title,
    intro:
      "The revised manuscript requires additional reviewer selection for the current review round.",
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      `Version: ${input.versionCode}`,
      `Review Round: ${input.roundNumber}`,
      `Continuing reviewers: ${input.continuedReviewerCount}`,
      `Required reviews: ${input.requiredReviewCount}`,
      `Additional reviewers needed: ${remaining}`,
      "The available continuing reviewers have been assigned automatically.",
      "Please access your Handling Editor workspace to select the remaining reviewers and complete the reviewer selection for this round.",
    ],
    signOff: "EDITORIAL",
  });

  return {
    title,
    body: rendered.text,
    htmlBody: rendered.html,
  };
}
