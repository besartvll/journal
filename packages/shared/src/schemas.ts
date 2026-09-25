import { z } from "zod";
import { validateOrcid } from "./orcid";

export const emailSchema = z.string().email();

export const manuscriptAuthorInputSchema = z.object({
  authorId: z.string().uuid().optional(),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: emailSchema,
  institution: z.string().min(1),
  academicTitle: z.string().optional(),
  address: z.string().optional(),
  country: z.string().min(1),
  orcid: z
    .string()
    .optional()
    .superRefine((value, context) => {
      if (!value?.trim()) return;
      const result = validateOrcid(value);
      if (!result.valid) {
        context.addIssue({ code: "custom", message: result.message });
      }
    }),
  authorOrder: z.number().int().positive(),
  role: z.enum(["Corresponding Author", "Co-author"]),
  isCorresponding: z.boolean(),
  contributionStatement: z.string().optional(),
});

export const manuscriptSubmissionSchema = z.object({
  journalId: z.string().uuid(),
  articleTypeId: z.string().uuid(),
  title: z.string().min(10),
  shortTitle: z.string().optional(),
  abstract: z.string().min(100),
  keywords: z.array(z.string().min(2)).min(1),
  jelCodes: z
    .array(z.string())
    .min(2, "Select at least two JEL codes.")
    .max(5, "Select no more than five JEL codes.")
    .refine(
      (codes) =>
        new Set(codes.map((code) => code.trim().toUpperCase())).size ===
        codes.length,
      "Duplicate JEL codes are not allowed.",
    ),
  language: z.string().default("en"),
  coverLetter: z.string().optional(),
  ethicalDeclarations: z.string().min(1),
  fundingInformation: z.string().optional(),
  conflictOfInterest: z.string().min(1),
  dataAvailability: z.string().min(1),
  authors: z.array(manuscriptAuthorInputSchema).min(1),
});

export function validateAuthorOrdering(
  authors: Array<{
    email: string;
    authorOrder: number;
    isCorresponding: boolean;
  }>,
) {
  const corresponding = authors.filter((author) => author.isCorresponding);
  if (corresponding.length !== 1) {
    throw new Error(
      "Every manuscript must have exactly one corresponding author.",
    );
  }

  const emails = new Set<string>();
  const orders = new Set<number>();
  for (const author of authors) {
    const email = author.email.toLowerCase();
    if (emails.has(email)) {
      throw new Error("An author cannot appear twice in the same manuscript.");
    }
    emails.add(email);
    if (orders.has(author.authorOrder)) {
      throw new Error("Author order cannot be duplicated.");
    }
    orders.add(author.authorOrder);
  }

  const ordered = [...orders].sort((a, b) => a - b);
  ordered.forEach((value, index) => {
    if (value !== index + 1) {
      throw new Error("Author order must be sequential.");
    }
  });
}
