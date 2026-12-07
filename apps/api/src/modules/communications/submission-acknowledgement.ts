import { renderJournalEmail } from "./email-template";

export function buildSubmissionAcknowledgement(input: {
  journal: { name: string; shortName: string };
  recipientName?: string;
  manuscriptReference: string;
  manuscriptTitle: string;
}) {
  const subject = `Submission Acknowledgement - ${input.manuscriptReference}`;
  const rendered = renderJournalEmail({
    category: "AUTHOR",
    journal: input.journal,
    recipientName: input.recipientName,
    title: "Submission acknowledgement",
    preheader: subject,
    intro: `Thank you for submitting your manuscript to ${input.journal.name}.`,
    paragraphs: [
      "We confirm that your manuscript has been received through ILIRIAS Management System.",
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      "Your submission will undergo an initial editorial check to assess completeness and compliance with the journal's submission requirements.",
      "You can monitor the status of your submission through your Author workspace in ILIRIAS Management System.",
      "Please include the manuscript ID in any correspondence concerning this submission.",
    ],
    noticeTitle: "Submission status",
    notice:
      "This acknowledgement confirms receipt of your submission. It does not constitute acceptance for peer review or publication.",
    signOff: "EDITORIAL",
  });
  return { subject, ...rendered };
}
