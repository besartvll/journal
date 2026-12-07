import { renderJournalEmail } from "./email-template";

export function buildReviewDeadlineReminderEmail(input: {
  journal: { name: string; shortName: string };
  recipientName?: string;
  manuscriptReference: string;
  manuscriptTitle: string;
  dueDate: string;
}) {
  const subject = `Review Deadline Reminder - Manuscript ${input.manuscriptReference}`;
  const rendered = renderJournalEmail({
    category: "REVIEWER",
    journal: input.journal,
    recipientName: input.recipientName ?? "Reviewer",
    title: "Review deadline reminder",
    preheader: subject,
    intro:
      "This is an automated reminder that your peer-review report is approaching its deadline.",
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      `Review deadline: ${input.dueDate}`,
      "Please submit your review through your Reviewer workspace by the deadline shown above.",
      "If additional time is required, you may submit a deadline-extension request through the system.",
    ],
    signOff: "SYSTEM",
  });

  return { subject, ...rendered };
}
