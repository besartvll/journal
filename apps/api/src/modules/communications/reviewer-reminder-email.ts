import { renderJournalEmail } from "./email-template";

export function buildReviewerReminderEmail(input: {
  journal: { name: string; shortName: string };
  recipientName?: string;
  manuscriptReference: string;
  manuscriptTitle: string;
  dueDate: string | null;
}) {
  const subject = `Reviewer Reminder - ${input.manuscriptReference}`;
  const rendered = renderJournalEmail({
    category: "REVIEWER",
    journal: input.journal,
    recipientName: input.recipientName ?? "Reviewer",
    title: "Peer-review reminder",
    preheader: subject,
    intro:
      "This is a reminder concerning your peer-review assignment for the manuscript below.",
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      ...(input.dueDate
        ? [`Review deadline: ${input.dueDate}`]
        : ["Please check your Reviewer workspace for the review deadline."]),
      "Please review the assignment and submit your report through your Reviewer workspace in ILIRIAS Management System.",
      "If you require additional time, you may submit a deadline-extension request through the system.",
      "Thank you for your contribution to the journal's peer-review process.",
    ],
    signOff: "EDITORIAL",
  });

  return { subject, ...rendered };
}
