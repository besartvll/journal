import { renderJournalEmail } from "./email-template";

export type InvitationDeadlineExtendedEmailInput = {
  journal: { name: string; shortName: string };
  recipientName: string;
  manuscriptReference: string;
  manuscriptTitle: string;
  responseDueDate: string;
};

export function buildInvitationDeadlineExtendedEmail(
  input: InvitationDeadlineExtendedEmailInput,
) {
  const title = `Review Invitation Deadline Extended - Manuscript ${input.manuscriptReference}`;

  const rendered = renderJournalEmail({
    category: "REVIEWER",
    journal: input.journal,
    recipientName: input.recipientName,
    title: "Review invitation response deadline extended",
    preheader: title,
    intro:
      "The deadline to respond to your review invitation for the following manuscript has been extended.",
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Title: ${input.manuscriptTitle}`,
      `New response deadline: ${input.responseDueDate}`,
      "Please access your Reviewer workspace to accept or decline the invitation by the new response deadline.",
    ],
    signOff: "EDITORIAL",
  });

  return {
    title,
    body: rendered.text,
    htmlBody: rendered.html,
  };
}
