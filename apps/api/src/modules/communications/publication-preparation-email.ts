import { renderJournalEmail } from "./email-template";

type PublicationPreparationEmailInput = {
  journal: { name: string; shortName: string };
  manuscriptReference: string;
  manuscriptTitle: string;
  versionCode: string;
};

export function buildPublicationPreparationEmail(
  input: PublicationPreparationEmailInput,
) {
  const title = `Publication Preparation - ${input.manuscriptReference}`;

  const rendered = renderJournalEmail({
    category: "PRODUCTION",
    journal: input.journal,
    recipientName: "Author(s)",
    title: "Your manuscript has entered production",
    preheader: title,
    intro: `Your accepted manuscript has entered the production and copyediting stage for ${input.journal.name}.`,
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      `Accepted version: ${input.versionCode}`,
      "The accepted manuscript is being prepared for publication.",
      "You will receive a separate notification when the production proof is available for your review.",
      "Please monitor your Author workspace and respond to any production queries communicated to you.",
      "This notification confirms the start of production. The publication date has not yet been confirmed.",
      `Thank you for your contribution to ${input.journal.name}.`,
    ],
    signOff: "PRODUCTION",
  });

  return {
    title,
    body: rendered.text,
    htmlBody: rendered.html,
  };
}
