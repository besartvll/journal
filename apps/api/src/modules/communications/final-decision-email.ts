import { renderJournalEmail } from "./email-template";

export function buildFinalDecisionEmail(input: {
  journal: { name: string; shortName: string };
  recipientName?: string;
  subject: string;
  body: string;
}) {
  const rendered = renderJournalEmail({
    category: "AUTHOR",
    journal: input.journal,
    recipientName: input.recipientName,
    title: "Final editorial decision",
    preheader: input.subject,
    paragraphs: input.body.split(/\r?\n/).filter((line) => line.length > 0),
    signOff: "EDITORIAL",
  });

  return {
    subject: input.subject,
    html: rendered.html,
    text: input.body,
  };
}
