import { renderJournalEmail } from "./email-template";

export type HandlingEditorReassignmentEmailInput = {
  journal: { name: string; shortName: string };
  recipientName: string;
  manuscriptReference: string;
  manuscriptTitle: string;
  reason?: string;
};

export function buildHandlingEditorReassignmentEmail(
  input: HandlingEditorReassignmentEmailInput,
) {
  const title = `Handling Editor reassignment - ${input.manuscriptReference}`;
  const reason = input.reason?.trim();

  const rendered = renderJournalEmail({
    category: "EDITORIAL",
    journal: input.journal,
    recipientName: input.recipientName,
    title: "Handling Editor reassignment",
    preheader: title,
    intro:
      "You have been assigned as the Handling Editor for the following manuscript.",
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      ...(reason ? [`Reason for reassignment: ${reason}`] : []),
      "Please access your Handling Editor workspace to review the manuscript's current status, available documents, and editorial history, and coordinate the next steps.",
    ],
    signOff: "EDITORIAL",
  });

  return {
    title,
    body: rendered.text,
    htmlBody: rendered.html,
  };
}
