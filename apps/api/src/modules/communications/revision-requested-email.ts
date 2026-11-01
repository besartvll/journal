import { renderJournalEmail } from "./email-template";

type RevisionRequestedEmailInput = {
  journal: { name: string; shortName: string };
  recipientName?: string;
  subject: string;
  manuscriptReference: string;
  manuscriptTitle: string;
  revisionType: "Minor revision" | "Major revision";
  dueDate?: string;
  decisionLetter: string;
};

export function buildRevisionRequestedEmail(
  input: RevisionRequestedEmailInput,
) {
  const rendered = renderJournalEmail({
    category: "AUTHOR",
    journal: input.journal,
    recipientName: input.recipientName || "Corresponding Author",
    title: "Revision requested for your manuscript",
    preheader: input.subject,
    intro: `Following the editorial assessment and peer-review process, a ${input.revisionType.toLowerCase()} has been requested for your manuscript submitted to ${input.journal.name}.`,
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      `Editorial decision: ${input.revisionType}`,
      ...(input.dueDate ? [`Revision deadline: ${input.dueDate}`] : []),
      "Editorial decision letter",
      input.decisionLetter,
      "Please access your Author workspace to review the editorial decision and the reviewer comments made available to you.",
      "Prepare your revised manuscript and a point-by-point response letter explaining how you have addressed the relevant comments. Where you disagree with a recommendation, provide a clear scholarly justification.",
      input.dueDate
        ? "Upload the required revision files and submit your revised manuscript through the system by the deadline indicated above."
        : "Upload the required revision files and submit your revised manuscript through the system.",
      `Thank you for your contribution to ${input.journal.name}.`,
    ],
    signOff: "EDITORIAL",
  });

  return {
    subject: input.subject,
    text: rendered.text,
    html: rendered.html,
  };
}
