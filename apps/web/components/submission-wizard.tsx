"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, Save, Send, Upload } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button, Field } from "@jms/ui";
import { useAuth } from "../lib/auth";

type JournalOption = {
  id: string;
  name: string;
  articleTypes: Array<{ id: string; name: string }>;
};

type SavedManuscript = {
  id: string;
  manuscriptId: string;
  currentVersion?: { id: string; versionId: string } | null;
};

type UploadCategory =
  | "ANONYMOUS_MANUSCRIPT"
  | "TITLE_PAGE"
  | "ANONYMOUS_SUPPLEMENTARY"
  | "IDENTIFYING_SUPPLEMENTARY";

type PendingFile = {
  key: string;
  file: File;
  category: UploadCategory;
  uploaded: boolean;
};

const schema = z.object({
  journalId: z.string().uuid("Select a journal."),
  articleTypeId: z.string().uuid("Select an article type."),
  title: z.string().min(3, "Enter a manuscript title."),
  shortTitle: z.string().optional(),
  abstract: z.string().optional(),
  keywords: z.string().optional(),
  jelClassifications: z.string().optional(),
  correspondingFirstName: z
    .string()
    .min(1, "Enter the corresponding author first name."),
  correspondingLastName: z
    .string()
    .min(1, "Enter the corresponding author last name."),
  correspondingEmail: z
    .string()
    .email("Enter a valid corresponding author email."),
  correspondingInstitution: z.string().min(1, "Enter an affiliation."),
  correspondingCountry: z.string().min(1, "Enter a country."),
  correspondingOrcid: z.string().optional(),
  coauthors: z.string().optional(),
  coverLetter: z.string().optional(),
  ethicalDeclarations: z.string().optional(),
  fundingInformation: z.string().optional(),
  conflictOfInterest: z.string().optional(),
  dataAvailability: z.string().optional(),
  originalityConfirmed: z.boolean().default(false),
  notUnderReviewElsewhere: z.boolean().default(false),
});

type FormData = z.infer<typeof schema>;

const steps = [
  "Article",
  "Metadata",
  "Authors",
  "Files",
  "Declarations",
  "Review",
];

export function SubmissionWizard() {
  const { authFetch, user } = useAuth();
  const router = useRouter();
  const [journals, setJournals] = useState<JournalOption[]>([]);
  const [draft, setDraft] = useState<SavedManuscript | null>(null);
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      journalId: "",
      articleTypeId: "",
      title: "",
      abstract: "",
      keywords: "",
      jelClassifications: "",
      correspondingFirstName: user?.firstName ?? "",
      correspondingLastName: user?.lastName ?? "",
      correspondingEmail: user?.email ?? "",
      correspondingInstitution: "",
      correspondingCountry: "Kosovo",
      originalityConfirmed: false,
      notUnderReviewElsewhere: false,
    },
  });

  const selectedJournal = journals.find(
    (journal) => journal.id === watch("journalId"),
  );
  const articleTypes = selectedJournal?.articleTypes ?? [];

  useEffect(() => {
    authFetch("/journals")
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.json() as Promise<JournalOption[]>;
      })
      .then((payload) => {
        setJournals(payload);
        if (payload[0]) {
          setValue("journalId", payload[0].id);
          if (payload[0].articleTypes[0])
            setValue("articleTypeId", payload[0].articleTypes[0].id);
        }
      })
      .catch(() =>
        setError("Journal settings could not be loaded. Please try again."),
      );
  }, [authFetch, setValue]);

  const currentValues = watch();
  const reviewItems = useMemo(
    () => [
      ["Journal", selectedJournal?.name ?? "Not selected"],
      [
        "Article type",
        articleTypes.find((type) => type.id === currentValues.articleTypeId)
          ?.name ?? "Not selected",
      ],
      ["Title", currentValues.title || "Missing"],
      ["Keywords", splitList(currentValues.keywords).join(", ") || "Missing"],
      [
        "Authors",
        buildAuthors(currentValues)
          .map((author) => author.email)
          .join(", "),
      ],
      [
        "Files",
        files.length
          ? files
              .map(
                (entry) => `${fileLabel(entry.category)}: ${entry.file.name}`,
              )
              .join(", ")
          : "Missing",
      ],
    ],
    [articleTypes, currentValues, files, selectedJournal],
  );

  async function saveDraft(values: FormData) {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const created = draft ?? (await createDraft(values));
      setDraft(created);
      const updated = await updateDraft(created.id, values);
      const withFiles = await uploadPendingFiles(updated);
      setDraft(withFiles);
      setMessage("Your manuscript draft has been saved.");
      return withFiles;
    } catch (saveError) {
      setError(
        messageForError(
          saveError,
          "The manuscript could not be saved because the database operation failed.",
        ),
      );
      throw saveError;
    } finally {
      setSaving(false);
    }
  }

  async function createDraft(values: FormData) {
    const response = await authFetch("/manuscripts", {
      method: "POST",
      body: JSON.stringify({
        journalId: values.journalId,
        articleTypeId: values.articleTypeId,
        title: values.title,
        shortTitle: values.shortTitle,
        abstract: values.abstract,
        keywords: splitList(values.keywords),
        jelClassifications: splitList(values.jelClassifications),
      }),
    });
    return parseResponse<SavedManuscript>(response);
  }

  async function updateDraft(id: string, values: FormData) {
    const response = await authFetch(`/manuscripts/${id}`, {
      method: "PATCH",
      body: JSON.stringify({
        articleTypeId: values.articleTypeId,
        title: values.title,
        shortTitle: values.shortTitle,
        abstract: values.abstract,
        keywords: splitList(values.keywords),
        jelClassifications: splitList(values.jelClassifications),
        authors: buildAuthors(values),
        coverLetter: values.coverLetter,
        ethicalDeclarations: values.ethicalDeclarations,
        fundingInformation: values.fundingInformation,
        conflictOfInterest: values.conflictOfInterest,
        dataAvailability: values.dataAvailability,
        originalityConfirmed: values.originalityConfirmed,
        notUnderReviewElsewhere: values.notUnderReviewElsewhere,
      }),
    });
    return parseResponse<SavedManuscript>(response);
  }

  async function uploadPendingFiles(manuscript: SavedManuscript) {
    if (!manuscript.currentVersion?.id) {
      throw new Error("The draft version is unavailable for file upload.");
    }
    for (const entry of files.filter((item) => !item.uploaded)) {
      const initiated = await parseResponse<{
        file: { id: string };
        uploadUrl: string;
        headers: Record<string, string>;
      }>(
        await authFetch(`/files/manuscript/${manuscript.id}/initiate-upload`, {
          method: "POST",
          body: JSON.stringify({
            versionId: manuscript.currentVersion.id,
            filename: entry.file.name,
            mimeType: entry.file.type || "application/octet-stream",
            sizeBytes: entry.file.size,
            category: entry.category,
          }),
        }),
      );
      const uploaded = await fetch(initiated.uploadUrl, {
        method: "PUT",
        headers: initiated.headers,
        body: entry.file,
      });
      if (!uploaded.ok)
        throw new Error(`Upload failed for ${entry.file.name}.`);
      await parseResponse(
        await authFetch(`/files/${initiated.file.id}/finalize-upload`, {
          method: "POST",
          body: JSON.stringify({
            checksum: await sha256(entry.file),
            metadataSanitizationConfirmed: true,
          }),
        }),
      );
      setFiles((current) =>
        current.map((item) =>
          item.key === entry.key ? { ...item, uploaded: true } : item,
        ),
      );
      entry.uploaded = true;
    }
    return manuscript;
  }

  function addFiles(category: UploadCategory, selected: File[]) {
    setFiles((current) => [
      ...current,
      ...selected.map((file) => ({
        key: `${category}:${file.name}:${file.size}:${file.lastModified}`,
        file,
        category,
        uploaded: false,
      })),
    ]);
  }

  async function submit(values: FormData) {
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const saved = await saveDraft(values);
      const response = await authFetch(`/manuscripts/${saved.id}/submit`, {
        method: "POST",
        body: "{}",
      });
      const submitted = await parseResponse<SavedManuscript>(response);
      setMessage(`Manuscript ${submitted.manuscriptId} has been submitted.`);
      router.push(`/manuscripts?submitted=${encodeURIComponent(submitted.id)}`);
    } catch (submitError) {
      setError(
        messageForError(
          submitError,
          "Please complete the highlighted fields before submitting.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="grid gap-6" onSubmit={handleSubmit(submit)}>
      <nav
        className="grid gap-2 sm:grid-cols-3 xl:grid-cols-6"
        aria-label="Submission steps"
      >
        {steps.map((label, index) => (
          <button
            type="button"
            key={label}
            onClick={() => setStep(index)}
            className={`rounded-md border px-3 py-2 text-sm font-medium ${
              step === index
                ? "border-moss bg-moss text-white"
                : "border-stone-300 bg-white text-stone-700"
            }`}
          >
            {index + 1}. {label}
          </button>
        ))}
      </nav>

      {message ? (
        <section className="border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          {message}
        </section>
      ) : null}
      {error ? (
        <section className="border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </section>
      ) : null}

      {step === 0 ? (
        <section className="grid gap-4 bg-white p-5 shadow-sm md:grid-cols-2">
          <Field label="Journal">
            <select {...register("journalId")}>
              <option value="">Select journal</option>
              {journals.map((journal) => (
                <option key={journal.id} value={journal.id}>
                  {journal.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Article type">
            <select {...register("articleTypeId")}>
              <option value="">Select article type</option>
              {articleTypes.map((articleType) => (
                <option key={articleType.id} value={articleType.id}>
                  {articleType.name}
                </option>
              ))}
            </select>
          </Field>
        </section>
      ) : null}

      {step === 1 ? (
        <section className="grid gap-4 bg-white p-5 shadow-sm md:grid-cols-2">
          <div className="md:col-span-2">
            <Field label="Manuscript title">
              <input {...register("title")} />
            </Field>
            {errors.title ? (
              <p className="mt-1 text-sm text-red-700">
                {errors.title.message}
              </p>
            ) : null}
          </div>
          <Field label="Short title">
            <input {...register("shortTitle")} />
          </Field>
          <Field label="Keywords">
            <input
              {...register("keywords")}
              placeholder="trade, growth, econometrics"
            />
          </Field>
          <Field label="JEL classifications">
            <input {...register("jelClassifications")} placeholder="C10, E10" />
          </Field>
          <div className="md:col-span-2">
            <Field label="Abstract">
              <textarea rows={7} {...register("abstract")} />
            </Field>
          </div>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="grid gap-4 bg-white p-5 shadow-sm md:grid-cols-2">
          <Field label="Corresponding author first name">
            <input {...register("correspondingFirstName")} />
          </Field>
          <Field label="Corresponding author last name">
            <input {...register("correspondingLastName")} />
          </Field>
          <Field label="Corresponding author email">
            <input type="email" {...register("correspondingEmail")} />
          </Field>
          <Field label="Affiliation">
            <input {...register("correspondingInstitution")} />
          </Field>
          <Field label="Country">
            <input {...register("correspondingCountry")} />
          </Field>
          <Field label="ORCID">
            <input
              {...register("correspondingOrcid")}
              placeholder="0000-0000-0000-0000"
            />
          </Field>
          <Field label="Co-authors in order">
            <textarea
              rows={4}
              {...register("coauthors")}
              placeholder="Name <email>, Institution, Country; Name <email>, Institution, Country"
            />
          </Field>
        </section>
      ) : null}

      {step === 3 ? (
        <section className="grid gap-4 bg-white p-5 shadow-sm">
          <div className="grid gap-4 md:grid-cols-2">
            <FilePicker
              label="Anonymized manuscript"
              required
              onFiles={(selected) => addFiles("ANONYMOUS_MANUSCRIPT", selected)}
            />
            <FilePicker
              label="Separate title page"
              required
              onFiles={(selected) => addFiles("TITLE_PAGE", selected)}
            />
            <FilePicker
              label="Anonymous supplementary files"
              multiple
              onFiles={(selected) =>
                addFiles("ANONYMOUS_SUPPLEMENTARY", selected)
              }
            />
            <FilePicker
              label="Identifying supplementary files"
              multiple
              onFiles={(selected) =>
                addFiles("IDENTIFYING_SUPPLEMENTARY", selected)
              }
            />
          </div>
          {files.length ? (
            <ul className="grid gap-2 text-sm text-stone-700">
              {files.map((entry) => (
                <li
                  key={entry.key}
                  className="flex items-center justify-between border-b border-stone-100 pb-2"
                >
                  <span>
                    {fileLabel(entry.category)}: {entry.file.name}
                  </span>
                  <span>{entry.uploaded ? "Uploaded" : "Pending"}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {step === 4 ? (
        <section className="grid gap-4 bg-white p-5 shadow-sm md:grid-cols-2">
          <Field label="Cover letter">
            <textarea rows={4} {...register("coverLetter")} />
          </Field>
          <Field label="Ethical declarations">
            <textarea rows={4} {...register("ethicalDeclarations")} />
          </Field>
          <Field label="Funding information">
            <textarea rows={4} {...register("fundingInformation")} />
          </Field>
          <Field label="Conflict of interest">
            <textarea rows={4} {...register("conflictOfInterest")} />
          </Field>
          <div className="md:col-span-2">
            <Field label="Data availability statement">
              <textarea rows={4} {...register("dataAvailability")} />
            </Field>
          </div>
          <label className="flex items-start gap-3 text-sm text-stone-700 md:col-span-2">
            <input
              type="checkbox"
              className="mt-1 size-4"
              {...register("originalityConfirmed")}
            />
            <span>
              I confirm that this manuscript is original and all authors approve
              the submission.
            </span>
          </label>
          <label className="flex items-start gap-3 text-sm text-stone-700 md:col-span-2">
            <input
              type="checkbox"
              className="mt-1 size-4"
              {...register("notUnderReviewElsewhere")}
            />
            <span>
              I confirm that this manuscript is not under review elsewhere.
            </span>
          </label>
        </section>
      ) : null}

      {step === 5 ? (
        <section className="grid gap-3 bg-white p-5 shadow-sm">
          {reviewItems.map(([label, value]) => (
            <div
              key={label}
              className="grid gap-1 border-b border-stone-100 pb-2 text-sm md:grid-cols-[180px_1fr]"
            >
              <dt className="font-medium text-stone-600">{label}</dt>
              <dd className="text-stone-950">{value}</dd>
            </div>
          ))}
        </section>
      ) : null}

      <div className="flex flex-wrap justify-between gap-3">
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={step === 0 || saving || submitting}
            onClick={() => setStep((value) => Math.max(0, value - 1))}
          >
            <ArrowLeft size={16} /> Back
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={step === steps.length - 1 || saving || submitting}
            onClick={() =>
              setStep((value) => Math.min(steps.length - 1, value + 1))
            }
          >
            Next <ArrowRight size={16} />
          </Button>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={saving || submitting}
            onClick={handleSubmit(saveDraft)}
          >
            <Save size={16} /> {saving ? "Saving" : "Save draft"}
          </Button>
          <Button type="submit" disabled={saving || submitting}>
            <Send size={16} /> {submitting ? "Submitting" : "Submit manuscript"}
          </Button>
        </div>
      </div>
    </form>
  );
}

async function parseResponse<T>(response: Response) {
  const payload = await response.json().catch(() => undefined);
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "message" in payload
        ? String((payload as { message: unknown }).message)
        : "Request failed.";
    throw new Error(message);
  }
  return payload as T;
}

function messageForError(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function splitList(value?: string) {
  return [
    ...new Set(
      (value ?? "")
        .split(/[;,]/)
        .map((part) => part.trim())
        .filter(Boolean),
    ),
  ];
}

function buildAuthors(values: FormData) {
  const primary = {
    firstName: values.correspondingFirstName,
    lastName: values.correspondingLastName,
    email: values.correspondingEmail,
    institution: values.correspondingInstitution,
    country: values.correspondingCountry,
    orcid: values.correspondingOrcid,
    authorOrder: 1,
    role: "Corresponding Author",
    isCorresponding: true,
  };
  const coauthors = (values.coauthors ?? "")
    .split(";")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry, index) => {
      const match = entry.match(/^(.*?)\s*<([^>]+)>\s*,?\s*(.*)$/);
      const name = (match?.[1] ?? entry).trim();
      const [firstName = name, ...lastParts] = name.split(/\s+/);
      const details = (match?.[3] ?? "").split(",").map((part) => part.trim());
      return {
        firstName,
        lastName: lastParts.join(" ") || "Coauthor",
        email: (match?.[2] ?? `coauthor-${index + 2}@example.invalid`).trim(),
        institution: details[0] || values.correspondingInstitution,
        country: details[1] || values.correspondingCountry,
        authorOrder: index + 2,
        role: "Co-author",
        isCorresponding: false,
      };
    });
  return [primary, ...coauthors];
}

function FilePicker({
  label,
  required = false,
  multiple = false,
  onFiles,
}: {
  label: string;
  required?: boolean;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
}) {
  return (
    <label className="flex min-h-32 cursor-pointer items-center justify-center rounded-md border border-dashed border-stone-300 bg-stone-50 p-4">
      <input
        type="file"
        className="sr-only"
        accept=".pdf,.doc,.docx,.txt"
        multiple={multiple}
        required={required}
        onChange={(event) => onFiles(Array.from(event.target.files ?? []))}
      />
      <div className="text-center">
        <Upload className="mx-auto text-stone-500" />
        <p className="mt-2 text-sm font-medium text-stone-700">{label}</p>
        <p className="text-xs text-stone-500">PDF, DOC, DOCX, or TXT</p>
      </div>
    </label>
  );
}

function fileLabel(category: UploadCategory) {
  return category.toLowerCase().replaceAll("_", " ");
}

async function sha256(file: File) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await file.arrayBuffer(),
  );
  return Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}
