import { renderJournalEmail } from "./email-template";

type EditorialRecommendationEmailInput = {
  journal: { name: string; shortName: string };
  manuscriptReference: string;
  manuscriptTitle: string;
  roundNumber: number;
  recommendation: string;
  rationale: string;
};

export function buildEditorialRecommendationEmail(
  input: EditorialRecommendationEmailInput,
) {
  const title = `Editorial Recommendation Submitted - ${input.manuscriptReference}`;
  const recommendation = input.recommendation
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

  const rendered = renderJournalEmail({
    category: "EDITORIAL",
    journal: input.journal,
    recipientName: "Managing Editor",
    title: "Editorial recommendation submitted",
    preheader: title,
    intro:
      "The Handling Editor has submitted an editorial recommendation following completion of the peer-review round.",
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      `Review Round: ${input.roundNumber}`,
      `Recommendation: ${recommendation}`,
      "Handling Editor rationale",
      input.rationale,
      "The manuscript is now awaiting the final editorial decision.",
      "Please access your Managing Editor workspace to review the recommendation, its rationale, and the submitted review reports before proceeding with the final editorial decision.",
    ],
    signOff: "EDITORIAL",
  });

  return {
    title,
    body: rendered.text,
    htmlBody: rendered.html,
  };
}
