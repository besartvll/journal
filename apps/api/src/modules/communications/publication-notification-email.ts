import { renderJournalEmail } from "./email-template";

type PublicationNotificationEmailInput = {
  journal: { name: string; shortName: string };
  manuscriptReference: string;
  manuscriptTitle: string;
  publicationDate: string;
  doi?: string | null;
  pageRange?: string | null;
  publicUrl?: string | null;
};

export function buildPublicationNotificationEmail(
  input: PublicationNotificationEmailInput,
) {
  const title = `Publication Notification - ${input.manuscriptReference}`;

  const rendered = renderJournalEmail({
    category: "PRODUCTION",
    journal: input.journal,
    recipientName: "Author(s)",
    title: "Your manuscript has been published",
    preheader: title,
    intro: `Your manuscript has been published in ${input.journal.name}.`,
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      `Publication date: ${input.publicationDate}`,
      ...(input.doi?.trim() ? [`DOI: ${input.doi.trim()}`] : []),
      ...(input.pageRange?.trim() ? [`Pages: ${input.pageRange.trim()}`] : []),
      ...(input.publicUrl?.trim()
        ? ["Article address:", input.publicUrl.trim()]
        : []),
      "Please use the published article details when citing or sharing your work.",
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
