import { renderJournalEmail } from "./email-template";

type ProofReadyEmailInput = {
  journal: { name: string; shortName: string };
  subject: string;
  body: string;
  correctedProof: boolean;
  managingEditorName: string;
};

export function buildProofReadyEmail(input: ProofReadyEmailInput) {
  const content = input.body.split("\nKind regards,")[0];
  const paragraphs = content
    .replace(/^Dear Author\(s\),\s*/, "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const rendered = renderJournalEmail({
    category: "PRODUCTION",
    journal: input.journal,
    recipientName: "Author(s)",
    title: input.correctedProof
      ? "Corrected proof ready for your review"
      : "Proof ready for your review",
    preheader: input.subject,
    intro: paragraphs[0],
    paragraphs: [
      ...paragraphs.slice(1),
      `Managing Editor: ${input.managingEditorName}`,
    ],
    signOff: "PRODUCTION",
  });

  return {
    title: input.subject,
    body: input.body,
    htmlBody: rendered.html,
  };
}
