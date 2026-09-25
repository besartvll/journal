"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  Save,
  Send,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";
import { Button, Field } from "@jms/ui";
import { formatOrcidInput, validateOrcid } from "@jms/shared";
import { useAuth } from "../lib/auth";
import { JelCodeMultiselect, type JelCodeOption } from "./jel-code-multiselect";

type JournalOption = {
  id: string;
  name: string;
  articleTypes: Array<{ id: string; name: string }>;
};

type SavedManuscript = {
  id: string;
  manuscriptId: string;
  journalId: string;
  articleTypeId: string;
  status: string;
  title: string;
  shortTitle: string | null;
  abstract: string;
  coverLetter: string | null;
  ethicalDeclarations: string | null;
  fundingInformation: string | null;
  conflictOfInterest: string | null;
  dataAvailability: string | null;
  originalityConfirmed: boolean;
  notUnderReviewElsewhere: boolean;
  currentVersion?: { id: string; versionId: string } | null;
  keywords: Array<{ keyword: { value: string } }>;
  jelCodes: Array<{ jelCode: JelCodeOption }>;
  authors: Array<{
    authorOrder: number;
    isCorresponding: boolean;
    affiliation: string | null;
    contributionStatement: string | null;
    firstNameSnapshot: string | null;
    lastNameSnapshot: string | null;
    emailSnapshot: string | null;
    orcidSnapshot: string | null;
    institutionSnapshot: string | null;
    academicTitleSnapshot: string | null;
    addressSnapshot: string | null;
    countrySnapshot: string | null;
    author: {
      firstName: string;
      lastName: string;
      email: string;
      institution: string | null;
      academicTitle: string | null;
      address: string | null;
      country: string | null;
      orcid: string | null;
    };
  }>;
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

type ExistingFile = {
  id: string;
  versionId: string | null;
  originalFilename: string;
  category: UploadCategory;
  processingStatus: string;
};

const schema = z.object({
  journalId: z.string().uuid("Select a journal."),
  articleTypeId: z.string().uuid("Select an article type."),
  title: z.string().min(3, "Enter a manuscript title."),
  shortTitle: z.string().optional(),
  abstract: z.string().optional(),
  keywords: z.string().optional(),
  jelCodes: z
    .array(z.string())
    .max(5, "Select no more than five JEL codes.")
    .refine(
      (codes) => new Set(codes).size === codes.length,
      "Duplicate JEL codes are not allowed.",
    ),
  authors: z
    .array(
      z.object({
        firstName: z.string().min(1, "Enter the author first name."),
        lastName: z.string().min(1, "Enter the author last name."),
        email: z.string().email("Enter a valid author email."),
        institution: z.string().min(1, "Enter the author affiliation."),
        academicTitle: z.string().optional(),
        address: z.string().optional(),
        contributionStatement: z.string().optional(),
        country: z.string().min(1, "Enter the author country."),
        orcid: z
          .string()
          .min(1, "Enter the author ORCID.")
          .superRefine((value, context) => {
            const result = validateOrcid(value);

            if (!result.valid) {
              context.addIssue({
                code: "custom",
                message: result.message,
              });
            }
          }),
        isCorresponding: z.boolean(),
      }),
    )
    .min(1, "Add at least one author.")
    .superRefine((authors, context) => {
      const correspondingAuthors = authors.filter(
        (author) => author.isCorresponding,
      );

      if (correspondingAuthors.length !== 1) {
        context.addIssue({
          code: "custom",
          message: "Select exactly one corresponding author.",
        });
      }

      const normalizedEmails = authors
        .map((author) => author.email.trim().toLowerCase())
        .filter(Boolean);

      if (new Set(normalizedEmails).size !== normalizedEmails.length) {
        context.addIssue({
          code: "custom",
          message: "The same author email cannot appear more than once.",
        });
      }
    }),
  coverLetter: z.string().optional(),
  ethicalDeclarations: z.string().optional(),
  fundingInformation: z.string().optional(),
  conflictOfInterest: z.string().optional(),
  dataAvailability: z.string().optional(),
  originalityConfirmed: z.boolean().default(false),
  notUnderReviewElsewhere: z.boolean().default(false),
});

const finalSubmissionSchema = schema.extend({
  title: z
    .string()
    .trim()
    .min(1, "Title is required.")
    .min(10, "Title must be at least 10 characters."),
  abstract: z
    .string()
    .trim()
    .min(1, "Abstract is required.")
    .min(100, "Abstract must be at least 100 characters."),
  jelCodes: z
    .array(z.string())
    .min(2, "Select at least 2 JEL codes.")
    .max(5, "Select no more than 5 JEL codes.")
    .refine(
      (codes) => new Set(codes).size === codes.length,
      "Duplicate JEL codes are not allowed.",
    ),
  ethicalDeclarations: z
    .string()
    .trim()
    .min(1, "Ethical declarations are required."),
  conflictOfInterest: z
    .string()
    .trim()
    .min(1, "Conflict of interest declaration is required."),
  dataAvailability: z
    .string()
    .trim()
    .min(1, "Data availability statement is required."),
  originalityConfirmed: z.boolean().refine(Boolean, {
    message: "Confirm that the manuscript is original and author-approved.",
  }),
  notUnderReviewElsewhere: z.boolean().refine(Boolean, {
    message: "Confirm that the manuscript is not under review elsewhere.",
  }),
});

type FormData = z.infer<typeof schema>;

type SubmissionValidationField =
  keyof FormData | "authors" | "anonymousManuscript" | "titlePage" | "version";

export type SubmissionValidationError = {
  field: SubmissionValidationField;
  message: string;
  step: number;
};

const steps = [
  "Article",
  "Metadata",
  "Authors",
  "Files",
  "Declarations",
  "Review",
];

export function SubmissionWizard() {
  const { accessToken, authFetch, user } = useAuth();
  const router = useRouter();
  const [journals, setJournals] = useState<JournalOption[]>([]);
  const [jelOptions, setJelOptions] = useState<JelCodeOption[]>([]);
  const [jelError, setJelError] = useState<string | null>(null);
  const [draft, setDraft] = useState<SavedManuscript | null>(null);
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [existingFiles, setExistingFiles] = useState<ExistingFile[]>([]);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [finalValidationAttempted, setFinalValidationAttempted] =
    useState(false);
  const [serverValidationErrors, setServerValidationErrors] = useState<
    SubmissionValidationError[]
  >([]);

  const {
    register,
    control,
    handleSubmit,
    watch,
    getValues,
    setValue,
    reset,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      journalId: "",
      articleTypeId: "",
      title: "",
      shortTitle: "",
      abstract: "",
      keywords: "",
      jelCodes: [],
      authors: [
        {
          firstName: user?.firstName ?? "",
          lastName: user?.lastName ?? "",
          email: user?.email ?? "",
          institution: "",
          academicTitle: "",
          address: "",
          contributionStatement: "",
          country: "Kosovo",
          orcid: "",
          isCorresponding: true,
        },
      ],
      coverLetter: "",
      ethicalDeclarations: "",
      fundingInformation: "",
      conflictOfInterest: "",
      dataAvailability: "",
      originalityConfirmed: false,
      notUnderReviewElsewhere: false,
    },
  });

  const selectedJournal = journals.find(
    (journal) => journal.id === watch("journalId"),
  );
  const articleTypes = selectedJournal?.articleTypes ?? [];
  const {
    fields: authorFields,
    append: appendAuthor,
    remove: removeAuthor,
    move: moveAuthor,
  } = useFieldArray({
    control,
    name: "authors",
  });

  const selectedAuthors = watch("authors");

  useEffect(() => {
    if (!accessToken) return;
    Promise.all([
      authFetch("/journals").then(parseResponse<JournalOption[]>),
      authFetch("/jel-codes?level=3").then(parseResponse<JelCodeOption[]>),
    ])
      .then(([journalPayload, jelPayload]) => {
        setJournals(journalPayload);
        setJelOptions(jelPayload);
        if (journalPayload[0] && !getValues("journalId")) {
          setValue("journalId", journalPayload[0].id);
          if (journalPayload[0].articleTypes[0])
            setValue("articleTypeId", journalPayload[0].articleTypes[0].id);
        }
      })
      .catch(() =>
        setError(
          "Submission reference data could not be loaded. Please try again.",
        ),
      );
  }, [accessToken, authFetch, getValues, setValue]);

  useEffect(() => {
    if (!accessToken || typeof window === "undefined") return;
    const draftId = new URLSearchParams(window.location.search).get("draft");
    if (!draftId) return;
    Promise.all([
      authFetch(`/manuscripts/${draftId}`).then(parseResponse<SavedManuscript>),
      authFetch(`/files/manuscript/${draftId}`).then(
        parseResponse<ExistingFile[]>,
      ),
    ])
      .then(([saved, restoredFiles]) => {
        if (
          !["DRAFT", "RETURNED_FOR_TECHNICAL_CORRECTIONS"].includes(
            saved.status,
          )
        ) {
          throw new Error(
            "This manuscript can no longer be edited as a draft.",
          );
        }
        setDraft(saved);
        setExistingFiles(restoredFiles);
        reset(formValuesForDraft(saved));
        setMessage(`Draft ${saved.manuscriptId} restored.`);
      })
      .catch((reason) =>
        setError(
          messageForError(reason, "The saved draft could not be restored."),
        ),
      );
  }, [accessToken, authFetch, reset]);

  const currentValues = watch();
  const currentValuesKey = JSON.stringify(currentValues);
  const currentExistingFiles = useMemo(
    () =>
      existingFiles.filter((entry) =>
        ["UPLOADED", "PENDING_REVIEW", "APPROVED"].includes(
          entry.processingStatus,
        ),
      ),
    [existingFiles],
  );
  const availableFileCategories = useMemo(
    () => [
      ...currentExistingFiles.map((entry) => entry.category),
      ...files.map((entry) => entry.category),
    ],
    [currentExistingFiles, files],
  );
  const localValidationErrors = useMemo(
    () =>
      finalValidationAttempted
        ? validateFinalSubmission(currentValues, availableFileCategories)
        : [],
    [availableFileCategories, currentValues, finalValidationAttempted],
  );
  const submissionErrors = useMemo(
    () => mergeValidationErrors(localValidationErrors, serverValidationErrors),
    [localValidationErrors, serverValidationErrors],
  );
  const errorSteps = useMemo(
    () => new Set(submissionErrors.map((entry) => entry.step)),
    [submissionErrors],
  );

  useEffect(() => {
    setServerValidationErrors([]);
  }, [currentValuesKey]);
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
      ["JEL codes", currentValues.jelCodes.join(", ") || "Missing"],
      [
          "Authors",
          buildAuthors(currentValues)
            .map((author, index) => {
              const fullName =
                `${author.firstName} ${author.lastName}`.trim();

              return author.isCorresponding
                ? `${index + 1}. ${fullName} (${author.email})`
                : `${index + 1}. ${fullName}`;
            })
            .join(", "),
        ],
      [
        "Files",
        files.length || currentExistingFiles.length
          ? [
              ...currentExistingFiles.map(
                (entry) =>
                  `${fileLabel(entry.category)}: ${entry.originalFilename}`,
              ),
              ...files.map(
                (entry) => `${fileLabel(entry.category)}: ${entry.file.name}`,
              ),
            ].join(", ")
          : "Missing",
      ],
    ],
    [articleTypes, currentExistingFiles, currentValues, files, selectedJournal],
  );

  function validationMessage(
    field: SubmissionValidationField,
    draftMessage?: unknown,
  ) {
    return (
      submissionErrors.find((entry) => entry.field === field)?.message ??
      (typeof draftMessage === "string" ? draftMessage : undefined)
    );
  }

  function revealValidationErrors(
    validationErrors: SubmissionValidationError[],
  ) {
    setFinalValidationAttempted(true);
    setError(null);
    setMessage(null);
    setJelError(null);
    const firstError = validationErrors[0];
    if (!firstError) return;
    setStep(firstError.step);
    focusValidationField(firstError.field);
  }

  function handleInvalidFinalSubmission() {
    revealValidationErrors(
      validateFinalSubmission(getValues(), availableFileCategories),
    );
  }

  async function saveDraft(values: FormData) {
    setSaving(true);
    setError(null);
    setJelError(null);
    setMessage(null);
    try {
      const isNewDraft = !draft;
      const created = draft ?? (await createDraft(values));
      setDraft(created);
      if (isNewDraft && typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("draft", created.id);
        window.history.replaceState(null, "", url);
      }
      const updated = await updateDraft(created.id, values);
      const withFiles = await uploadPendingFiles(updated);
      setDraft(withFiles);
      setMessage("Your manuscript draft has been saved.");
      return withFiles;
    } catch (saveError) {
      if (saveError instanceof ApiResponseError) {
        setJelError(saveError.errors.jelCodes?.[0] ?? null);
      }
      setError(
        messageForError(
          saveError,
          "The manuscript could not be saved because the database operation failed.",
        ),
      );
      return null;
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
        jelCodes: values.jelCodes,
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
        jelCodes: values.jelCodes,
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
      const checksum = await sha256(entry.file);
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
            checksum,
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
            checksum,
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
    setServerValidationErrors([]);

    const newEntries = selected.map((file) => ({
      key: `${category}:${file.name}:${file.size}:${file.lastModified}`,
      file,
      category,
      uploaded: false,
    }));

    const isSingletonCategory =
      category === "ANONYMOUS_MANUSCRIPT" ||
      category === "TITLE_PAGE";

    setFiles((current) =>
      isSingletonCategory
        ? [
            ...current.filter((entry) => entry.category !== category),
            ...newEntries.slice(-1),
          ]
        : [...current, ...newEntries],
    );
  }

  async function submit(values: FormData) {
    const validationErrors = validateFinalSubmission(
      values,
      availableFileCategories,
    );
    if (validationErrors.length) {
      revealValidationErrors(validationErrors);
      return;
    }
    setSubmitting(true);
    setError(null);
    setJelError(null);
    setMessage(null);
    try {
      const saved = await saveDraft(values);
      if (!saved) return;
      const response = await authFetch(`/manuscripts/${saved.id}/submit`, {
        method: "POST",
        body: "{}",
      });
      const submitted = await parseResponse<SavedManuscript>(response);
      setMessage(`Manuscript ${submitted.manuscriptId} has been submitted.`);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.delete("draft");
        window.history.replaceState(null, "", url);
      }
      router.push(`/manuscripts?submitted=${encodeURIComponent(submitted.id)}`);
    } catch (submitError) {
      if (submitError instanceof ApiResponseError) {
        const apiValidationErrors = mapApiValidationErrors(submitError.errors);
        if (apiValidationErrors.length) {
          setServerValidationErrors(apiValidationErrors);
          revealValidationErrors(apiValidationErrors);
          return;
        }
      }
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
    <form
      className="grid gap-6"
      noValidate
      onSubmit={handleSubmit(submit, handleInvalidFinalSubmission)}
    >
      <nav
        className="grid gap-2 sm:grid-cols-3 xl:grid-cols-6"
        aria-label="Submission steps"
      >
        {steps.map((label, index) => {
          const hasErrors = errorSteps.has(index);
          return (
            <button
              type="button"
              key={label}
              aria-current={step === index ? "step" : undefined}
              aria-label={`${index + 1}. ${label}${
                hasErrors ? ": contains validation errors" : ""
              }`}
              data-has-errors={hasErrors || undefined}
              onClick={() => setStep(index)}
              className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium ${
                step === index
                  ? "border-moss bg-moss text-white"
                  : hasErrors
                    ? "border-red-400 bg-red-50 text-red-800"
                    : "border-stone-300 bg-white text-stone-700"
              }`}
            >
              {index + 1}. {label}
              {hasErrors ? <CircleAlert size={15} aria-hidden="true" /> : null}
            </button>
          );
        })}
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
      {submissionErrors.length ? (
        <ValidationSummary errors={submissionErrors} />
      ) : null}

      {step === 0 ? (
        <section className="grid gap-4 bg-white p-5 shadow-sm md:grid-cols-2">
          <div className="grid gap-1">
            <Field label="Journal">
              <select
                {...register("journalId")}
                data-validation-field="journalId"
                aria-invalid={Boolean(
                  validationMessage("journalId", errors.journalId?.message),
                )}
                className={invalidFieldClass(
                  validationMessage("journalId", errors.journalId?.message),
                )}
              >
                <option value="">Select journal</option>
                {journals.map((journal) => (
                  <option key={journal.id} value={journal.id}>
                    {journal.name}
                  </option>
                ))}
              </select>
            </Field>
            <InlineError
              message={validationMessage(
                "journalId",
                errors.journalId?.message,
              )}
            />
          </div>
          <div className="grid gap-1">
            <Field label="Article type">
              <select
                {...register("articleTypeId")}
                data-validation-field="articleTypeId"
                aria-invalid={Boolean(
                  validationMessage(
                    "articleTypeId",
                    errors.articleTypeId?.message,
                  ),
                )}
                className={invalidFieldClass(
                  validationMessage(
                    "articleTypeId",
                    errors.articleTypeId?.message,
                  ),
                )}
              >
                <option value="">Select article type</option>
                {articleTypes.map((articleType) => (
                  <option key={articleType.id} value={articleType.id}>
                    {articleType.name}
                  </option>
                ))}
              </select>
            </Field>
            <InlineError
              message={validationMessage(
                "articleTypeId",
                errors.articleTypeId?.message,
              )}
            />
          </div>
        </section>
      ) : null}

      {step === 1 ? (
        <section className="grid gap-4 bg-white p-5 shadow-sm md:grid-cols-2">
          <div className="md:col-span-2">
            <Field label="Manuscript title">
              <input
                {...register("title")}
                data-validation-field="title"
                aria-invalid={Boolean(
                  validationMessage("title", errors.title?.message),
                )}
                className={invalidFieldClass(
                  validationMessage("title", errors.title?.message),
                )}
              />
            </Field>
            <InlineError
              message={validationMessage("title", errors.title?.message)}
            />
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
          <div data-validation-field="jelCodes">
            <JelCodeMultiselect
              options={jelOptions}
              selected={watch("jelCodes")}
              loading={!jelOptions.length}
              error={
                jelError ??
                validationMessage("jelCodes", errors.jelCodes?.message)
              }
              onChange={(codes) => {
                setValue("jelCodes", codes, {
                  shouldDirty: true,
                  shouldValidate: true,
                });
                setJelError(null);
              }}
            />
          </div>
          <div className="md:col-span-2">
            <Field label="Abstract">
              <textarea
                rows={7}
                {...register("abstract")}
                data-validation-field="abstract"
                aria-invalid={Boolean(validationMessage("abstract"))}
                className={invalidFieldClass(validationMessage("abstract"))}
              />
            </Field>
            <InlineError message={validationMessage("abstract")} />
          </div>
        </section>
      ) : null}

      {step === 2 ? (
        <section
          className="grid gap-5 bg-white p-5 shadow-sm"
          data-validation-field="authors"
        >
          <div>
            <h3 className="text-lg font-semibold text-stone-900">
              Authors
            </h3>

            <p className="mt-1 text-sm text-stone-600">
              Add all authors in the exact order in which they should appear
              in the article. Select exactly one author as the corresponding
              author.
            </p>
          </div>

          {authorFields.map((field, index) => {
            const isCorresponding =
              selectedAuthors?.[index]?.isCorresponding ?? false;

            return (
              <div
                key={field.id}
                className="grid gap-4 rounded-xl border border-stone-200 p-4 md:grid-cols-2"
              >
                <div className="flex flex-col gap-3 md:col-span-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-4">
                    <strong className="text-stone-900">
                      Author {index + 1}
                    </strong>

                    <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-stone-700">
                      <input
                        type="checkbox"
                        checked={isCorresponding}
                        className="h-4 w-4 shrink-0 accent-stone-900"
                        onChange={() => {
                          const currentAuthors = getValues("authors");

                          currentAuthors.forEach((_, authorIndex) => {
                            setValue(
                              `authors.${authorIndex}.isCorresponding`,
                              authorIndex === index,
                              {
                                shouldDirty: true,
                                shouldValidate: true,
                              },
                            );
                          });
                        }}
                      />

                      Corresponding author
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={index === 0}
                      onClick={() => moveAuthor(index, index - 1)}
                    >
                      Move up
                    </Button>

                    <Button
                      type="button"
                      variant="secondary"
                      disabled={index === authorFields.length - 1}
                      onClick={() => moveAuthor(index, index + 1)}
                    >
                      Move down
                    </Button>

                    <Button
                      type="button"
                      variant="secondary"
                      disabled={authorFields.length === 1}
                      onClick={() => {
                        const currentAuthors = getValues("authors");

                        if (
                          currentAuthors[index]?.isCorresponding &&
                          currentAuthors.length > 1
                        ) {
                          const replacementIndex = index === 0 ? 1 : 0;

                          setValue(
                            `authors.${replacementIndex}.isCorresponding`,
                            true,
                            {
                              shouldDirty: true,
                              shouldValidate: true,
                            },
                          );
                        }

                        removeAuthor(index);
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                </div>

                <Field label="First name">
                  <input
                    {...register(`authors.${index}.firstName`)}
                  />
                </Field>

                <Field label="Last name">
                  <input
                    {...register(`authors.${index}.lastName`)}
                  />
                </Field>

                <Field label="Email">
                  <input
                    type="email"
                    {...register(`authors.${index}.email`)}
                  />
                </Field>

                <Field label="Academic title">
                  <input
                    {...register(`authors.${index}.academicTitle`)}
                    placeholder="e.g. Associate Professor, Dr."
                  />
                </Field>

                <Field label="Affiliation">
                  <input
                    {...register(`authors.${index}.institution`)}
                  />
                </Field>

                <Field label="Country">
                  <input
                    {...register(`authors.${index}.country`)}
                  />
                </Field>

                <div className="md:col-span-2">
                  <Field label="Address">
                    <input
                      {...register(`authors.${index}.address`)}
                      placeholder="Department, institution, city, postal code"
                    />
                  </Field>
                </div>

                <div className="grid gap-1">
                  <Field label="ORCID *">
                    <input
                      {...register(`authors.${index}.orcid`)}
                      data-validation-field={`authors.${index}.orcid`}
                      placeholder="0000-0000-0000-0000"
                      inputMode="text"
                      autoComplete="off"
                      aria-invalid={Boolean(
                        errors.authors?.[index]?.orcid?.message,
                      )}
                      className={invalidFieldClass(
                        errors.authors?.[index]?.orcid?.message,
                      )}
                      onChange={(event) =>
                        setValue(
                          `authors.${index}.orcid`,
                          formatOrcidInput(event.target.value),
                          {
                            shouldDirty: true,
                            shouldValidate: true,
                          },
                        )
                      }
                    />
                  </Field>

                  <InlineError
                    message={errors.authors?.[index]?.orcid?.message}
                  />
                </div>
              </div>
            );
          })}

          <div className="flex justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                appendAuthor({
                  firstName: "",
                  lastName: "",
                  email: "",
                  institution: "",
                  academicTitle: "",
                  address: "",
                  contributionStatement: "",
                  country: valuesCountryFallback(
                    getValues("authors.0.country"),
                  ),
                  orcid: "",
                  isCorresponding: false,
                })
              }
            >
              Add author
            </Button>
          </div>

          <InlineError message={validationMessage("authors")} />
        </section>
      ) : null}

      {step === 3 ? (
        <section className="grid gap-4 bg-white p-5 shadow-sm">
          <div className="grid gap-4 md:grid-cols-2">
            <FilePicker
              label="Anonymized manuscript"
              required
              validationField="anonymousManuscript"
              error={validationMessage("anonymousManuscript")}
              onFiles={(selected) => addFiles("ANONYMOUS_MANUSCRIPT", selected)}
            />
            <FilePicker
              label="Separate title page"
              required
              validationField="titlePage"
              error={validationMessage("titlePage")}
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
          {currentExistingFiles.length ? (
            <ul className="grid gap-2 text-sm text-stone-700">
              {currentExistingFiles.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between border-b border-stone-100 pb-2"
                >
                  <span>
                    {fileLabel(entry.category)}: {entry.originalFilename}
                  </span>
                  <span>Uploaded</span>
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
          <div
            className="grid gap-1"
            data-validation-field="ethicalDeclarations"
          >
            <Field label="Ethical declarations">
              <textarea
                rows={4}
                {...register("ethicalDeclarations")}
                aria-invalid={Boolean(validationMessage("ethicalDeclarations"))}
                className={invalidFieldClass(
                  validationMessage("ethicalDeclarations"),
                )}
              />
            </Field>
            <InlineError message={validationMessage("ethicalDeclarations")} />
          </div>
          <Field label="Funding information">
            <textarea rows={4} {...register("fundingInformation")} />
          </Field>
          <div
            className="grid gap-1"
            data-validation-field="conflictOfInterest"
          >
            <Field label="Conflict of interest">
              <textarea
                rows={4}
                {...register("conflictOfInterest")}
                aria-invalid={Boolean(validationMessage("conflictOfInterest"))}
                className={invalidFieldClass(
                  validationMessage("conflictOfInterest"),
                )}
              />
            </Field>
            <InlineError message={validationMessage("conflictOfInterest")} />
          </div>
          <div
            className="md:col-span-2"
            data-validation-field="dataAvailability"
          >
            <Field label="Data availability statement">
              <textarea
                rows={4}
                {...register("dataAvailability")}
                aria-invalid={Boolean(validationMessage("dataAvailability"))}
                className={invalidFieldClass(
                  validationMessage("dataAvailability"),
                )}
              />
            </Field>
            <InlineError message={validationMessage("dataAvailability")} />
          </div>
          <div className="grid gap-1 md:col-span-2">
            <label className="flex items-start gap-3 text-sm text-stone-700">
              <input
                type="checkbox"
                data-validation-field="originalityConfirmed"
                aria-invalid={Boolean(
                  validationMessage("originalityConfirmed"),
                )}
                className={`mt-1 size-4 ${invalidCheckboxClass(
                  validationMessage("originalityConfirmed"),
                )}`}
                {...register("originalityConfirmed")}
              />
              <span>
                I confirm that this manuscript is original and all authors
                approve the submission.
              </span>
            </label>
            <InlineError message={validationMessage("originalityConfirmed")} />
          </div>
          <div className="grid gap-1 md:col-span-2">
            <label className="flex items-start gap-3 text-sm text-stone-700">
              <input
                type="checkbox"
                data-validation-field="notUnderReviewElsewhere"
                aria-invalid={Boolean(
                  validationMessage("notUnderReviewElsewhere"),
                )}
                className={`mt-1 size-4 ${invalidCheckboxClass(
                  validationMessage("notUnderReviewElsewhere"),
                )}`}
                {...register("notUnderReviewElsewhere")}
              />
              <span>
                I confirm that this manuscript is not under review elsewhere.
              </span>
            </label>
            <InlineError
              message={validationMessage("notUnderReviewElsewhere")}
            />
          </div>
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
    const record =
      payload && typeof payload === "object"
        ? (payload as Record<string, unknown>)
        : {};
    const errors = normalizeApiErrors(record.errors);
    const message = Array.isArray(record.message)
      ? record.message.map(String).join(" ")
      : typeof record.message === "string"
        ? record.message
        : (Object.values(errors)[0]?.[0] ?? "Request failed.");
    throw new ApiResponseError(message, errors);
  }
  return payload as T;
}

class ApiResponseError extends Error {
  constructor(
    message: string,
    readonly errors: Record<string, string[]>,
  ) {
    super(message);
    this.name = "ApiResponseError";
  }
}

function normalizeApiErrors(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).map(([key, messages]) => [
      key,
      Array.isArray(messages) ? messages.map(String) : [String(messages)],
    ]),
  );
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

function formValuesForDraft(manuscript: SavedManuscript): FormData {
  const authors = [...manuscript.authors]
    .sort((left, right) => left.authorOrder - right.authorOrder)
    .map((entry) => ({
      firstName:
        entry.firstNameSnapshot ?? entry.author.firstName ?? "",
      lastName:
        entry.lastNameSnapshot ?? entry.author.lastName ?? "",
      email:
        entry.emailSnapshot ?? entry.author.email ?? "",
      institution:
        entry.institutionSnapshot ??
        entry.affiliation ??
        entry.author.institution ??
        "",
      academicTitle:
        entry.academicTitleSnapshot ??
        entry.author.academicTitle ??
        "",
      address:
        entry.addressSnapshot ??
        entry.author.address ??
        "",

      country:
        entry.countrySnapshot ??
        entry.author.country ??
        "",
      orcid:
        entry.orcidSnapshot ??
        entry.author.orcid ??
        "",
      isCorresponding: entry.isCorresponding,
    }));

  return {
    journalId: manuscript.journalId,
    articleTypeId: manuscript.articleTypeId,
    title: manuscript.title,
    shortTitle: manuscript.shortTitle ?? "",
    abstract: manuscript.abstract,
    keywords: manuscript.keywords
      .map((entry) => entry.keyword.value)
      .join(", "),
    jelCodes: manuscript.jelCodes.map((entry) => entry.jelCode.code),
    authors,
    coverLetter: manuscript.coverLetter ?? "",
    ethicalDeclarations: manuscript.ethicalDeclarations ?? "",
    fundingInformation: manuscript.fundingInformation ?? "",
    conflictOfInterest: manuscript.conflictOfInterest ?? "",
    dataAvailability: manuscript.dataAvailability ?? "",
    originalityConfirmed: manuscript.originalityConfirmed,
    notUnderReviewElsewhere: manuscript.notUnderReviewElsewhere,
  };
}

function valuesCountryFallback(value: string | undefined) {
  return value?.trim() || "Kosovo";
}

function buildAuthors(values: FormData) {
  return values.authors.map((entry, index) => ({
    firstName: entry.firstName.trim(),
    lastName: entry.lastName.trim(),
    email: entry.email.trim(),
    institution: entry.institution.trim(),
    academicTitle: entry.academicTitle?.trim() || undefined,
    address: entry.address?.trim() || undefined,

    country: entry.country.trim(),
    orcid: entry.orcid?.trim() || undefined,
    authorOrder: index + 1,
    role: entry.isCorresponding
      ? ("Corresponding Author" as const)
      : ("Co-author" as const),
    isCorresponding: entry.isCorresponding,
  }));
}

const validationStepByField: Record<SubmissionValidationField, number> = {
  journalId: 0,
  articleTypeId: 0,
  title: 1,
  shortTitle: 1,
  abstract: 1,
  keywords: 1,
  jelCodes: 1,
  authors: 2,
  anonymousManuscript: 3,
  titlePage: 3,
  version: 3,
  coverLetter: 4,
  ethicalDeclarations: 4,
  fundingInformation: 4,
  conflictOfInterest: 4,
  dataAvailability: 4,
  originalityConfirmed: 4,
  notUnderReviewElsewhere: 4,
};

export function validateFinalSubmission(
  values: unknown,
  fileCategories: readonly string[],
) {
  const result = finalSubmissionSchema.safeParse(values);
  const validationErrors: SubmissionValidationError[] = [];
  if (!result.success) {
    for (const issue of result.error.issues) {
      const field = issue.path[0] as SubmissionValidationField | undefined;
      if (
        !field ||
        validationErrors.some((entry) => entry.field === field) ||
        validationStepByField[field] === undefined
      ) {
        continue;
      }
      validationErrors.push({
        field,
        message: issue.message,
        step: validationStepByField[field],
      });
    }
  }
  if (!fileCategories.includes("ANONYMOUS_MANUSCRIPT")) {
    validationErrors.push({
      field: "anonymousManuscript",
      message: "Anonymous manuscript file is required.",
      step: validationStepByField.anonymousManuscript,
    });
  }
  if (!fileCategories.includes("TITLE_PAGE")) {
    validationErrors.push({
      field: "titlePage",
      message: "Separate title page file is required.",
      step: validationStepByField.titlePage,
    });
  }
  return validationErrors.sort((left, right) => left.step - right.step);
}

function mapApiValidationErrors(errors: Record<string, string[]>) {
  const aliases: Record<string, SubmissionValidationField> = {
    ethics: "ethicalDeclarations",
    conflict: "conflictOfInterest",
    dataAvailabilityStatement: "dataAvailability",
    version: "anonymousManuscript",
  };
  return Object.entries(errors)
    .map(([apiField, messages]) => {
      const field =
        aliases[apiField] ?? (apiField as SubmissionValidationField);
      const step = validationStepByField[field];
      if (step === undefined || !messages[0]) return null;
      return { field, message: messages[0], step };
    })
    .filter((entry): entry is SubmissionValidationError => Boolean(entry))
    .sort((left, right) => left.step - right.step);
}

function mergeValidationErrors(
  localErrors: SubmissionValidationError[],
  serverErrors: SubmissionValidationError[],
) {
  const merged = new Map<
    SubmissionValidationField,
    SubmissionValidationError
  >();
  for (const entry of [...serverErrors, ...localErrors]) {
    if (!merged.has(entry.field)) merged.set(entry.field, entry);
  }
  return [...merged.values()].sort((left, right) => left.step - right.step);
}

function focusValidationField(field: SubmissionValidationField) {
  if (typeof window === "undefined") return;
  window.setTimeout(() => {
    const root = document.querySelector<HTMLElement>(
      `[data-validation-field="${field}"]`,
    );
    const focusTarget = root?.matches("input, select, textarea, button")
      ? root
      : root?.querySelector<HTMLElement>("input, select, textarea, button");
    root?.scrollIntoView({ behavior: "smooth", block: "center" });
    focusTarget?.focus({ preventScroll: true });
  });
}

function invalidFieldClass(error?: string) {
  return error
    ? "border-red-500 focus:border-red-600 focus:ring-red-600/20"
    : undefined;
}

function invalidCheckboxClass(error?: string) {
  return error ? "ring-2 ring-red-500 ring-offset-1" : "";
}

function InlineError({ message }: { message?: string }) {
  return message ? (
    <p role="alert" className="mt-1 text-sm text-red-700">
      {message}
    </p>
  ) : null;
}

function ValidationSummary({
  errors,
}: {
  errors: SubmissionValidationError[];
}) {
  return (
    <section
      role="alert"
      aria-label="Submission validation summary"
      className="border border-red-200 bg-red-50 p-4 text-sm text-red-900"
    >
      <p className="font-semibold">
        Resolve {errors.length === 1 ? "this item" : "these items"} before
        submitting:
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {errors.map((entry) => (
          <li key={entry.field}>{entry.message}</li>
        ))}
      </ul>
    </section>
  );
}

function FilePicker({
  label,
  required = false,
  multiple = false,
  validationField,
  error,
  onFiles,
}: {
  label: string;
  required?: boolean;
  multiple?: boolean;
  validationField?: SubmissionValidationField;
  error?: string;
  onFiles: (files: File[]) => void;
}) {
  return (
    <label
      data-validation-field={validationField}
      className={`flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-md border border-dashed bg-stone-50 p-4 ${
        error ? "border-red-500 ring-2 ring-red-500/20" : "border-stone-300"
      }`}
    >
      <input
        type="file"
        className="sr-only"
        accept=".pdf,.doc,.docx,.txt"
        multiple={multiple}
        aria-required={required}
        aria-invalid={Boolean(error)}
        onChange={(event) => onFiles(Array.from(event.target.files ?? []))}
      />
      <div className="text-center">
        <Upload className="mx-auto text-stone-500" />
        <p className="mt-2 text-sm font-medium text-stone-700">{label}</p>
        <p className="text-xs text-stone-500">PDF, DOC, DOCX, or TXT</p>
      </div>
      <InlineError message={error} />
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






