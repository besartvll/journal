import { renderJournalEmail } from "./email-template";

export function buildRevisionSubmittedEmail(input: {
  journal: { name: string; shortName: string };
  manuscriptReference: string;
  manuscriptTitle: string;
  versionCode: string;
  versionNumber: number;
  status: string;
}) {
  const statusLabel = input.status
    ? input.status
        .toLowerCase()
        .replace(/_/g, " ")
        .replace(/^./, (letter) => letter.toUpperCase())
    : "Status unavailable";

  const nextStep =
    input.status === "UNDER_REVIEW"
      ? "The revised manuscript is under review. You may monitor the progress of the re-review through your Handling Editor workspace."
      : input.status === "REVIEWER_SELECTION"
        ? "The revised manuscript is awaiting reviewer selection. Please check the review round in your Handling Editor workspace and select any additional reviewers required."
        : "Please check the current review round and any pending actions in your Handling Editor workspace.";

  const subject = `Revision Submitted - ${input.manuscriptReference}`;
  const rendered = renderJournalEmail({
    category: "EDITORIAL",
    journal: input.journal,
    recipientName: "Handling Editor",
    title: "Revised manuscript submitted",
    preheader: subject,
    intro: `The author has submitted a revised version of "${input.manuscriptTitle}".`,
    paragraphs: [
      `Manuscript ID: ${input.manuscriptReference}`,
      `Version: ${input.versionCode}`,
      `Revision version number: ${input.versionNumber}`,
      `Status: ${statusLabel}`,
      "The revised manuscript version has been locked and the next review round has been initiated automatically.",
      "Eligible reviewers from the previous round have been continued automatically where applicable.",
      nextStep,
    ],
    signOff: "EDITORIAL",
  });

  return { subject, ...rendered };
}
