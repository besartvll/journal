"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../lib/auth";

type ApplicationStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "MORE_INFORMATION_REQUIRED"
  | "APPROVED"
  | "REJECTED"
  | "WITHDRAWN";

type ExpertiseLevel = "HIGH" | "MODERATE" | "WORKING_KNOWLEDGE";

type JelCode = {
  id: string;
  code: string;
  label: string;
  level: number;
  parentCode: string | null;
};

type ApplicationJelCode = {
  jelCodeId: string;
  expertiseLevel: ExpertiseLevel;
  jelCode?: JelCode;
};

type Publication = {
  id?: string;
  title: string;
  journal: string;
  year: number;
  doi?: string | null;
  url?: string | null;
};

type ApplicationDocument = {
  id: string;
  documentType: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number | string;
  active: boolean;
};

type JournalOption = { id: string; name: string; shortName: string };

type ReviewerApplication = {
  journalId: string | null;
  journal?: JournalOption | null;
  id: string;
  status: ApplicationStatus;

  firstName: string;
  lastName: string;
  email: string;

  country?: string | null;
  institution?: string | null;
  department?: string | null;
  academicTitle?: string | null;
  highestAcademicDegree?: string | null;

  institutionalProfileUrl?: string | null;
  institutionalEmail?: string | null;

  orcid?: string | null;
  scopusAuthorId?: string | null;
  wosResearcherId?: string | null;
  googleScholarUrl?: string | null;

  researchInterests?: string[];
  keywords?: string[];

  yearsResearchExperience?: number | null;
  peerReviewedPublications?: number | null;

  previousReviewExperience?: boolean | null;
  journalsReviewed?: string[];

  biography?: string | null;

  conflictOfInterestAccepted?: boolean;
  confidentialityAccepted?: boolean;
  responsibleAiAccepted?: boolean;
  informationAccuracyConfirmed?: boolean;

  representativePublications?: Publication[];
  jelCodes?: ApplicationJelCode[];
  documents?: ApplicationDocument[];

  submittedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

type FormState = {
  firstName: string;
  lastName: string;
  country: string;
  institution: string;
  department: string;
  academicTitle: string;
  highestAcademicDegree: string;
  institutionalProfileUrl: string;
  institutionalEmail: string;
  orcid: string;
  scopusAuthorId: string;
  wosResearcherId: string;
  googleScholarUrl: string;
  researchInterests: string;
  keywords: string;
  yearsResearchExperience: string;
  peerReviewedPublications: string;
  previousReviewExperience: boolean;
  journalsReviewed: string;
  biography: string;
  conflictOfInterestAccepted: boolean;
  confidentialityAccepted: boolean;
  responsibleAiAccepted: boolean;
  informationAccuracyConfirmed: boolean;
};

const EMPTY_FORM: FormState = {
  firstName: "",
  lastName: "",
  country: "",
  institution: "",
  department: "",
  academicTitle: "",
  highestAcademicDegree: "",
  institutionalProfileUrl: "",
  institutionalEmail: "",
  orcid: "",
  scopusAuthorId: "",
  wosResearcherId: "",
  googleScholarUrl: "",
  researchInterests: "",
  keywords: "",
  yearsResearchExperience: "",
  peerReviewedPublications: "",
  previousReviewExperience: false,
  journalsReviewed: "",
  biography: "",
  conflictOfInterestAccepted: false,
  confidentialityAccepted: false,
  responsibleAiAccepted: false,
  informationAccuracyConfirmed: false,
};

const EMPTY_PUBLICATION: Publication = {
  title: "",
  journal: "",
  year: new Date().getFullYear(),
  doi: "",
  url: "",
};

function normalizeList(value: string) {
  return value
    .split(/[\n,;]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function formatList(value?: string[]) {
  return value?.join(", ") ?? "";
}

function formatStatus(status: ApplicationStatus) {
  return status
    .toLowerCase()
    .split("_")
    .map((entry) => entry.charAt(0).toUpperCase() + entry.slice(1))
    .join(" ");
}

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => undefined);

  if (!response.ok) {
    if (payload && typeof payload === "object") {
      const record = payload as Record<string, unknown>;

      if (Array.isArray(record.missingFields)) {
        throw new Error(
          `Reviewer application is incomplete: ${record.missingFields
            .map(String)
            .join(", ")}`,
        );
      }
      if (Array.isArray(record.message)) {
        throw new Error(record.message.map(String).join(" "));
      }

      if (typeof record.message === "string") {
        throw new Error(record.message);
      }
    }

    throw new Error("Request failed.");
  }

  return payload as T;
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

function fileMimeType(file: File) {
  if (file.type) return file.type;

  const lower = file.name.toLowerCase();

  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".doc")) return "application/msword";
  if (lower.endsWith(".docx")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }

  return "application/octet-stream";
}

function fieldClassName(disabled = false) {
  return [
    "w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm",
    "text-stone-900 outline-none transition focus:border-stone-500",
    "focus:ring-2 focus:ring-stone-200",
    disabled ? "cursor-not-allowed bg-stone-100 text-stone-500" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function sectionClassName() {
  return "rounded-2xl border border-stone-200 bg-white p-6 shadow-sm";
}

export function ReviewerApplicationForm() {
  const { user, authFetch } = useAuth();
  const [journals, setJournals] = useState<JournalOption[]>([]);
  const [selectedJournalId, setSelectedJournalId] = useState("");
  const [allApplications, setAllApplications] = useState<ReviewerApplication[]>(
    [],
  );

  useEffect(() => {
    let cancelled = false;
    authFetch("/journals")
      .then(parseResponse<JournalOption[]>)
      .then((items) => {
        if (cancelled) return;
        setJournals(items);
        setSelectedJournalId((current) => current || items[0]?.id || "");
      })
      .catch((err) => {
        if (!cancelled)
          setError(
            err instanceof Error ? err.message : "Unable to load journals.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [authFetch]);

  const [application, setApplication] = useState<ReviewerApplication | null>(
    null,
  );
  const [form, setForm] = useState<FormState>(EMPTY_FORM);

  const [publications, setPublications] = useState<Publication[]>([
    { ...EMPTY_PUBLICATION },
    { ...EMPTY_PUBLICATION },
    { ...EMPTY_PUBLICATION },
  ]);

  const [jelCodes, setJelCodes] = useState<JelCode[]>([]);
  const [selectedJelCodes, setSelectedJelCodes] = useState<
    ApplicationJelCode[]
  >([]);

  const [jelSearch, setJelSearch] = useState("");
  const [cvFile, setCvFile] = useState<File | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingCv, setUploadingCv] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const editable =
    application?.status === "DRAFT" ||
    application?.status === "MORE_INFORMATION_REQUIRED";

  const activeCv = useMemo(
    () =>
      application?.documents?.find(
        (document) => document.documentType === "CV" && document.active,
      ),
    [application],
  );

  const filteredJelCodes = useMemo(() => {
    const search = jelSearch.trim().toLowerCase();

    const available = jelCodes.filter(
      (code) =>
        !selectedJelCodes.some(
          (selected) =>
            selected.jelCodeId === code.id || selected.jelCode?.id === code.id,
        ),
    );

    if (!search) return available.slice(0, 80);

    return available
      .filter(
        (entry) =>
          entry.code.toLowerCase().includes(search) ||
          entry.label.toLowerCase().includes(search),
      )
      .slice(0, 80);
  }, [jelCodes, jelSearch, selectedJelCodes]);

  const hydrate = useCallback((next: ReviewerApplication) => {
    setApplication(next);

    setForm({
      firstName: next.firstName ?? "",
      lastName: next.lastName ?? "",
      country: next.country ?? "",
      institution: next.institution ?? "",
      department: next.department ?? "",
      academicTitle: next.academicTitle ?? "",
      highestAcademicDegree: next.highestAcademicDegree ?? "",
      institutionalProfileUrl: next.institutionalProfileUrl ?? "",
      institutionalEmail: next.institutionalEmail ?? "",
      orcid: next.orcid ?? "",
      scopusAuthorId: next.scopusAuthorId ?? "",
      wosResearcherId: next.wosResearcherId ?? "",
      googleScholarUrl: next.googleScholarUrl ?? "",
      researchInterests: formatList(next.researchInterests),
      keywords: formatList(next.keywords),
      yearsResearchExperience:
        next.yearsResearchExperience !== null &&
        next.yearsResearchExperience !== undefined
          ? String(next.yearsResearchExperience)
          : "",
      peerReviewedPublications:
        next.peerReviewedPublications !== null &&
        next.peerReviewedPublications !== undefined
          ? String(next.peerReviewedPublications)
          : "",
      previousReviewExperience: Boolean(next.previousReviewExperience),
      journalsReviewed: formatList(next.journalsReviewed),
      biography: next.biography ?? "",
      conflictOfInterestAccepted: Boolean(next.conflictOfInterestAccepted),
      confidentialityAccepted: Boolean(next.confidentialityAccepted),
      responsibleAiAccepted: Boolean(next.responsibleAiAccepted),
      informationAccuracyConfirmed: Boolean(next.informationAccuracyConfirmed),
    });

    setPublications(
      next.representativePublications?.length
        ? next.representativePublications.map((publication) => ({
            ...publication,
            doi: publication.doi ?? "",
            url: publication.url ?? "",
          }))
        : [
            { ...EMPTY_PUBLICATION },
            { ...EMPTY_PUBLICATION },
            { ...EMPTY_PUBLICATION },
          ],
    );

    setSelectedJelCodes(
      next.jelCodes?.map((entry) => ({
        jelCodeId: entry.jelCodeId ?? entry.jelCode?.id ?? "",
        expertiseLevel: entry.expertiseLevel,
        jelCode: entry.jelCode,
      })) ?? [],
    );
  }, []);

  const loadApplication = useCallback(async () => {
    const mine = await parseResponse<ReviewerApplication[]>(
      await authFetch("/reviewer-applications/me"),
    );

    setAllApplications(mine);
    const selected = mine.find(
      (entry) =>
        entry.journalId === selectedJournalId ||
        `legacy:${entry.id}` === selectedJournalId,
    );
    if (selected) {
      hydrate(selected);
    } else {
      setApplication(null);
    }
  }, [authFetch, hydrate, selectedJournalId]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        setLoading(true);
        setError(null);

        const [mineResponse, jelResponse] = await Promise.all([
          authFetch("/reviewer-applications/me"),
          authFetch("/jel-codes?level=3"),
        ]);

        const mine = await parseResponse<ReviewerApplication[]>(mineResponse);

        const codes = await parseResponse<JelCode[]>(jelResponse);

        if (cancelled) return;

        setJelCodes(codes);

        setAllApplications(mine);
        const selected = mine.find(
          (entry) =>
            entry.journalId === selectedJournalId ||
            `legacy:${entry.id}` === selectedJournalId,
        );
        if (selected) hydrate(selected);
        else setApplication(null);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load application.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [authFetch, hydrate, selectedJournalId]);

  async function createApplication() {
    if (!user) return;
    if (!journals.some((entry) => entry.id === selectedJournalId)) {
      setError("Select a journal before starting an application.");
      return;
    }

    try {
      setSaving(true);
      setError(null);
      setMessage(null);

      const firstName =
        "firstName" in user && typeof user.firstName === "string"
          ? user.firstName
          : "";

      const lastName =
        "lastName" in user && typeof user.lastName === "string"
          ? user.lastName
          : "";

      const email =
        "email" in user && typeof user.email === "string" ? user.email : "";

      if (!firstName || !lastName || !email) {
        throw new Error(
          "Your account profile must contain first name, last name, and email before starting a reviewer application.",
        );
      }

      const created = await parseResponse<ReviewerApplication>(
        await authFetch("/reviewer-applications", {
          method: "POST",
          body: JSON.stringify({
            journalId: selectedJournalId,
            firstName,
            lastName,
            email,
          }),
        }),
      );

      hydrate(created);
      setMessage("Reviewer application draft created.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to create application.",
      );
    } finally {
      setSaving(false);
    }
  }

  function updateForm<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));
  }

  async function saveDraft() {
    if (!application || !editable) return;

    try {
      setSaving(true);
      setError(null);
      setMessage(null);

      const profile = await parseResponse<ReviewerApplication>(
        await authFetch(`/reviewer-applications/${application.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            country: form.country.trim(),
            institution: form.institution.trim(),
            department: form.department.trim(),
            academicTitle: form.academicTitle.trim(),
            highestAcademicDegree: form.highestAcademicDegree.trim(),
            institutionalProfileUrl:
              form.institutionalProfileUrl.trim() || undefined,
            institutionalEmail: form.institutionalEmail.trim() || undefined,
            orcid: form.orcid.trim() || undefined,
            scopusAuthorId: form.scopusAuthorId.trim(),
            wosResearcherId: form.wosResearcherId.trim(),
            googleScholarUrl: form.googleScholarUrl.trim() || undefined,
            researchInterests: normalizeList(form.researchInterests),
            keywords: normalizeList(form.keywords),
            yearsResearchExperience:
              form.yearsResearchExperience === ""
                ? undefined
                : Number(form.yearsResearchExperience),
            peerReviewedPublications:
              form.peerReviewedPublications === ""
                ? undefined
                : Number(form.peerReviewedPublications),
            previousReviewExperience: form.previousReviewExperience,
            journalsReviewed: normalizeList(form.journalsReviewed),
            biography: form.biography.trim(),
            conflictOfInterestAccepted: form.conflictOfInterestAccepted,
            confidentialityAccepted: form.confidentialityAccepted,
            responsibleAiAccepted: form.responsibleAiAccepted,
            informationAccuracyConfirmed: form.informationAccuracyConfirmed,
          }),
        }),
      );

      const normalizedPublications = publications
        .filter(
          (publication) =>
            publication.title.trim() || publication.journal.trim(),
        )
        .map((publication) => ({
          title: publication.title.trim(),
          journal: publication.journal.trim(),
          year: Number(publication.year),
          doi: publication.doi?.trim() || undefined,
          url: publication.url?.trim() || undefined,
        }));

      await parseResponse<ReviewerApplication>(
        await authFetch(
          `/reviewer-applications/${application.id}/representative-publications`,
          {
            method: "PUT",
            body: JSON.stringify({
              representativePublications: normalizedPublications,
            }),
          },
        ),
      );

      const saved = await parseResponse<ReviewerApplication>(
        await authFetch(`/reviewer-applications/${application.id}/jel-codes`, {
          method: "PUT",
          body: JSON.stringify({
            jelCodes: selectedJelCodes.map((entry) => ({
              jelCodeId: entry.jelCodeId,
              expertiseLevel: entry.expertiseLevel,
            })),
          }),
        }),
      );

      hydrate(saved ?? profile);
      setMessage("Reviewer application draft saved.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save application.",
      );
    } finally {
      setSaving(false);
    }
  }

  function addPublication() {
    if (!editable) return;

    setPublications((current) => [
      ...current,
      {
        ...EMPTY_PUBLICATION,
        year: new Date().getFullYear(),
      },
    ]);
  }

  function updatePublication(
    index: number,
    key: keyof Publication,
    value: string | number,
  ) {
    if (!editable) return;

    setPublications((current) =>
      current.map((publication, currentIndex) =>
        currentIndex === index
          ? {
              ...publication,
              [key]: value,
            }
          : publication,
      ),
    );
  }

  function removePublication(index: number) {
    if (!editable) return;

    setPublications((current) =>
      current.filter((_, currentIndex) => currentIndex !== index),
    );
  }

  function addJelCode(code: JelCode) {
    if (!editable) return;

    setSelectedJelCodes((current) => [
      ...current,
      {
        jelCodeId: code.id,
        expertiseLevel: "MODERATE",
        jelCode: code,
      },
    ]);

    setJelSearch("");
  }

  function removeJelCode(jelCodeId: string) {
    if (!editable) return;

    setSelectedJelCodes((current) =>
      current.filter((entry) => entry.jelCodeId !== jelCodeId),
    );
  }

  function updateJelExpertise(
    jelCodeId: string,
    expertiseLevel: ExpertiseLevel,
  ) {
    if (!editable) return;

    setSelectedJelCodes((current) =>
      current.map((entry) =>
        entry.jelCodeId === jelCodeId
          ? {
              ...entry,
              expertiseLevel,
            }
          : entry,
      ),
    );
  }

  async function uploadCv() {
    if (!application || !editable || !cvFile) return;

    try {
      setUploadingCv(true);
      setError(null);
      setMessage(null);

      if (cvFile.size > 20 * 1024 * 1024) {
        throw new Error("CV cannot exceed 20 MB.");
      }

      const mimeType = fileMimeType(cvFile);

      if (
        ![
          "application/pdf",
          "application/msword",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ].includes(mimeType)
      ) {
        throw new Error("CV must be a PDF, DOC, or DOCX file.");
      }

      const checksum = await sha256(cvFile);

      const initiated = await parseResponse<{
        document: ApplicationDocument;
        uploadUrl: string;
        headers: Record<string, string>;
      }>(
        await authFetch(
          `/reviewer-applications/${application.id}/cv/initiate-upload`,
          {
            method: "POST",
            body: JSON.stringify({
              filename: cvFile.name,
              mimeType,
              sizeBytes: cvFile.size,
              checksum,
            }),
          },
        ),
      );

      const uploaded = await fetch(initiated.uploadUrl, {
        method: "PUT",
        headers: initiated.headers,
        body: cvFile,
      });

      if (!uploaded.ok) {
        throw new Error("CV upload failed.");
      }

      const finalized = await parseResponse<ReviewerApplication>(
        await authFetch(
          `/reviewer-applications/${application.id}/cv/${initiated.document.id}/finalize-upload`,
          {
            method: "POST",
            body: JSON.stringify({
              checksum,
            }),
          },
        ),
      );

      hydrate(finalized);
      setCvFile(null);
      setMessage("CV uploaded successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to upload CV.");
    } finally {
      setUploadingCv(false);
    }
  }

  async function openCv() {
    if (!application) return;

    try {
      setError(null);

      const signed = await parseResponse<{
        url?: string;
        signedUrl?: string;
      }>(
        await authFetch(
          `/reviewer-applications/mine/${application.id}/cv/signed-url`,
        ),
      );

      const url = signed.url ?? signed.signedUrl;

      if (!url) {
        throw new Error("CV download URL was not returned.");
      }

      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to open CV.");
    }
  }

  async function submitApplication() {
    if (!application || !editable) return;

    try {
      setSubmitting(true);
      setError(null);
      setMessage(null);

      await saveDraft();

      const submitted = await parseResponse<ReviewerApplication>(
        await authFetch(`/reviewer-applications/${application.id}/submit`, {
          method: "POST",
          body: "{}",
        }),
      );

      hydrate(submitted);
      setMessage("Your reviewer application has been submitted successfully.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to submit application.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function withdrawApplication() {
    if (!application) return;

    if (
      !window.confirm(
        "Are you sure you want to withdraw this reviewer application?",
      )
    ) {
      return;
    }

    try {
      setSaving(true);
      setError(null);
      setMessage(null);

      const withdrawn = await parseResponse<ReviewerApplication>(
        await authFetch(`/reviewer-applications/${application.id}/withdraw`, {
          method: "POST",
          body: "{}",
        }),
      );

      hydrate(withdrawn);
      setMessage("Reviewer application withdrawn.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to withdraw application.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function reopenApplication() {
    if (!application || application.status !== "WITHDRAWN") return;

    if (
      !window.confirm(
        "Reopen this reviewer application and continue editing it?",
      )
    ) {
      return;
    }

    try {
      setSaving(true);
      setError(null);
      setMessage(null);

      const reopened = await parseResponse<ReviewerApplication>(
        await authFetch(`/reviewer-applications/${application.id}/reopen`, {
          method: "POST",
          body: "{}",
        }),
      );

      hydrate(reopened);
      setMessage(
        "Reviewer application reopened. You can continue editing your application.",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to reopen reviewer application.",
      );
    } finally {
      setSaving(false);
    }
  }

  const journalSelector = (
    <section className={sectionClassName()}>
      <label
        className="block text-sm font-semibold"
        htmlFor="reviewer-application-journal"
      >
        Application journal
      </label>
      <select
        id="reviewer-application-journal"
        className={fieldClassName()}
        value={selectedJournalId}
        disabled={saving || submitting || uploadingCv}
        onChange={(event) => {
          setApplication(null);
          setSelectedJournalId(event.target.value);
          setError(null);
          setMessage(null);
        }}
      >
        <option value="">Select a journal</option>
        {journals.map((journal) => (
          <option key={journal.id} value={journal.id}>
            {journal.name}
          </option>
        ))}
        {allApplications
          .filter((entry) => !entry.journalId)
          .map((entry) => (
            <option key={entry.id} value={`legacy:${entry.id}`}>
              Legacy application — journal not linked ({entry.id.slice(0, 8)})
            </option>
          ))}
      </select>
      <p className="mt-2 text-sm text-stone-600">
        Each journal evaluates and approves its own reviewer applications.
      </p>
      {application && !application.journalId ? (
        <p className="mt-2 text-sm text-amber-800">
          This older application requires a verified journal link by the System
          Administrator before submission or approval.
        </p>
      ) : null}
    </section>
  );

  if (loading) {
    return (
      <div className={sectionClassName()}>
        <p className="text-sm text-stone-600">
          Loading reviewer application...
        </p>
      </div>
    );
  }

  if (!application) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        {journalSelector}
        {error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        ) : null}

        <div className={sectionClassName()}>
          <h2 className="text-xl font-semibold text-stone-900">
            Become a reviewer
          </h2>

          <p className="mt-3 text-sm leading-6 text-stone-600">
            Apply to join the journal's reviewer community. Your application
            will be evaluated by the editorial team based on academic
            qualifications, research expertise, publication record, and
            reviewing experience.
          </p>

          <button
            type="button"
            disabled={saving}
            onClick={() => void createApplication()}
            className="mt-6 rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Creating..." : "Start reviewer application"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {journalSelector}
      <div className="flex flex-col gap-4 rounded-2xl border border-stone-200 bg-stone-50 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            Application status
          </p>
          <h2 className="mt-1 text-lg font-semibold text-stone-900">
            {formatStatus(application.status)}
          </h2>
        </div>

        <div className="text-sm text-stone-600">
          Application ID:{" "}
          <span className="font-mono text-xs">{application.id}</span>
        </div>
      </div>

      {application.status === "MORE_INFORMATION_REQUIRED" ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          The editorial team has requested additional information. Update your
          application and submit it again when ready.
        </div>
      ) : null}

      {application.status === "SUBMITTED" ? (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          Your application has been submitted and is awaiting editorial review.
        </div>
      ) : null}

      {application.status === "UNDER_REVIEW" ? (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          Your reviewer application is currently under editorial review.
        </div>
      ) : null}

      {application.status === "APPROVED" ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Your reviewer application has been approved.
        </div>
      ) : null}

      {application.status === "REJECTED" ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          This reviewer application was not approved.
        </div>
      ) : null}

      {application.status === "WITHDRAWN" ? (
        <div className="rounded-xl border border-stone-200 bg-stone-100 px-4 py-3 text-sm text-stone-700">
          This reviewer application has been withdrawn.
        </div>
      ) : null}

      {message ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {message}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      <section className={sectionClassName()}>
        <h3 className="text-lg font-semibold text-stone-900">
          1. Personal and institutional information
        </h3>

        <p className="mt-1 text-sm text-stone-500">
          Provide your current academic and institutional information.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="First name">
            <input
              disabled={!editable}
              className={fieldClassName(!editable)}
              value={form.firstName}
              onChange={(event) => updateForm("firstName", event.target.value)}
            />
          </Field>

          <Field label="Last name">
            <input
              disabled={!editable}
              className={fieldClassName(!editable)}
              value={form.lastName}
              onChange={(event) => updateForm("lastName", event.target.value)}
            />
          </Field>

          <Field label="Country">
            <input
              disabled={!editable}
              className={fieldClassName(!editable)}
              value={form.country}
              onChange={(event) => updateForm("country", event.target.value)}
            />
          </Field>

          <Field label="Institution">
            <input
              disabled={!editable}
              className={fieldClassName(!editable)}
              value={form.institution}
              onChange={(event) =>
                updateForm("institution", event.target.value)
              }
            />
          </Field>

          <Field label="Department">
            <input
              disabled={!editable}
              className={fieldClassName(!editable)}
              value={form.department}
              onChange={(event) => updateForm("department", event.target.value)}
            />
          </Field>

          <Field label="Academic title">
            <input
              disabled={!editable}
              className={fieldClassName(!editable)}
              value={form.academicTitle}
              onChange={(event) =>
                updateForm("academicTitle", event.target.value)
              }
            />
          </Field>

          <Field label="Highest academic degree">
            <input
              disabled={!editable}
              className={fieldClassName(!editable)}
              value={form.highestAcademicDegree}
              onChange={(event) =>
                updateForm("highestAcademicDegree", event.target.value)
              }
            />
          </Field>

          <Field label="Institutional email">
            <input
              disabled={!editable}
              type="email"
              className={fieldClassName(!editable)}
              value={form.institutionalEmail}
              onChange={(event) =>
                updateForm("institutionalEmail", event.target.value)
              }
            />
          </Field>

          <div className="sm:col-span-2">
            <Field label="Institutional profile URL">
              <input
                disabled={!editable}
                type="url"
                placeholder="https://..."
                className={fieldClassName(!editable)}
                value={form.institutionalProfileUrl}
                onChange={(event) =>
                  updateForm("institutionalProfileUrl", event.target.value)
                }
              />
            </Field>
          </div>
        </div>
      </section>

      <section className={sectionClassName()}>
        <h3 className="text-lg font-semibold text-stone-900">
          2. Scholarly profiles
        </h3>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="ORCID">
            <input
              disabled={!editable}
              placeholder="0000-0000-0000-0000"
              className={fieldClassName(!editable)}
              value={form.orcid}
              onChange={(event) => updateForm("orcid", event.target.value)}
            />
          </Field>

          <Field label="Scopus Author ID">
            <input
              disabled={!editable}
              className={fieldClassName(!editable)}
              value={form.scopusAuthorId}
              onChange={(event) =>
                updateForm("scopusAuthorId", event.target.value)
              }
            />
          </Field>

          <Field label="Web of Science Researcher ID">
            <input
              disabled={!editable}
              className={fieldClassName(!editable)}
              value={form.wosResearcherId}
              onChange={(event) =>
                updateForm("wosResearcherId", event.target.value)
              }
            />
          </Field>

          <Field label="Google Scholar profile">
            <input
              disabled={!editable}
              type="url"
              placeholder="https://..."
              className={fieldClassName(!editable)}
              value={form.googleScholarUrl}
              onChange={(event) =>
                updateForm("googleScholarUrl", event.target.value)
              }
            />
          </Field>
        </div>
      </section>

      <section className={sectionClassName()}>
        <h3 className="text-lg font-semibold text-stone-900">
          3. Research expertise
        </h3>

        <div className="mt-5 space-y-4">
          <Field label="Research interests">
            <textarea
              disabled={!editable}
              rows={3}
              placeholder="Corporate finance, digital transformation, entrepreneurship..."
              className={fieldClassName(!editable)}
              value={form.researchInterests}
              onChange={(event) =>
                updateForm("researchInterests", event.target.value)
              }
            />
          </Field>

          <Field label="Keywords">
            <textarea
              disabled={!editable}
              rows={2}
              placeholder="Separate keywords with commas"
              className={fieldClassName(!editable)}
              value={form.keywords}
              onChange={(event) => updateForm("keywords", event.target.value)}
            />
          </Field>
        </div>
      </section>

      <section className={sectionClassName()}>
        <h3 className="text-lg font-semibold text-stone-900">
          4. JEL classification
        </h3>

        <p className="mt-1 text-sm text-stone-500">
          Select the JEL areas that best represent your reviewing expertise.
        </p>

        {editable ? (
          <div className="mt-5">
            <input
              className={fieldClassName()}
              placeholder="Search JEL code or subject..."
              value={jelSearch}
              onChange={(event) => setJelSearch(event.target.value)}
            />

            {jelSearch ? (
              <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-stone-200 bg-white">
                {filteredJelCodes.length ? (
                  filteredJelCodes.map((code) => (
                    <button
                      key={code.id}
                      type="button"
                      onClick={() => addJelCode(code)}
                      className="block w-full border-b border-stone-100 px-4 py-3 text-left last:border-0 hover:bg-stone-50"
                    >
                      <span className="font-semibold text-stone-900">
                        {code.code}
                      </span>
                      <span className="ml-2 text-sm text-stone-600">
                        {code.label}
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="px-4 py-3 text-sm text-stone-500">
                    No JEL codes found.
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mt-5 space-y-3">
          {selectedJelCodes.length ? (
            selectedJelCodes.map((entry) => {
              const code =
                entry.jelCode ??
                jelCodes.find((candidate) => candidate.id === entry.jelCodeId);

              return (
                <div
                  key={entry.jelCodeId}
                  className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-stone-900">
                      {code?.code ?? "JEL"}
                    </div>
                    <div className="text-sm text-stone-600">
                      {code?.label ?? ""}
                    </div>
                  </div>

                  <select
                    disabled={!editable}
                    className={fieldClassName(!editable)}
                    value={entry.expertiseLevel}
                    onChange={(event) =>
                      updateJelExpertise(
                        entry.jelCodeId,
                        event.target.value as ExpertiseLevel,
                      )
                    }
                  >
                    <option value="HIGH">High expertise</option>
                    <option value="MODERATE">Moderate expertise</option>
                    <option value="WORKING_KNOWLEDGE">Working knowledge</option>
                  </select>

                  {editable ? (
                    <button
                      type="button"
                      onClick={() => removeJelCode(entry.jelCodeId)}
                      className="text-sm font-medium text-red-700 hover:text-red-800"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
              );
            })
          ) : (
            <p className="text-sm text-stone-500">No JEL codes selected yet.</p>
          )}
        </div>
      </section>

      <section className={sectionClassName()}>
        <h3 className="text-lg font-semibold text-stone-900">
          5. Research and review experience
        </h3>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="Years of research experience">
            <input
              disabled={!editable}
              type="number"
              min={0}
              max={100}
              className={fieldClassName(!editable)}
              value={form.yearsResearchExperience}
              onChange={(event) =>
                updateForm("yearsResearchExperience", event.target.value)
              }
            />
          </Field>

          <Field label="Peer-reviewed publications">
            <input
              disabled={!editable}
              type="number"
              min={0}
              className={fieldClassName(!editable)}
              value={form.peerReviewedPublications}
              onChange={(event) =>
                updateForm("peerReviewedPublications", event.target.value)
              }
            />
          </Field>
        </div>

        <label className="mt-5 flex items-start gap-3 text-sm text-stone-700">
          <input
            disabled={!editable}
            type="checkbox"
            className="mt-1 h-4 w-4 shrink-0 accent-stone-900"
            checked={form.previousReviewExperience}
            onChange={(event) =>
              updateForm("previousReviewExperience", event.target.checked)
            }
          />

          <span>I have previous peer-review experience.</span>
        </label>

        <div className="mt-4">
          <Field label="Journals previously reviewed for">
            <textarea
              disabled={!editable}
              rows={3}
              placeholder="Separate journal names with commas or new lines"
              className={fieldClassName(!editable)}
              value={form.journalsReviewed}
              onChange={(event) =>
                updateForm("journalsReviewed", event.target.value)
              }
            />
          </Field>
        </div>

        <div className="mt-4">
          <Field label="Short academic biography">
            <textarea
              disabled={!editable}
              rows={5}
              maxLength={5000}
              className={fieldClassName(!editable)}
              value={form.biography}
              onChange={(event) => updateForm("biography", event.target.value)}
            />
          </Field>
        </div>
      </section>

      <section className={sectionClassName()}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-stone-900">
              6. Representative publications
            </h3>

            <p className="mt-1 text-sm text-stone-500">
              Provide your most relevant scholarly publications.
            </p>
          </div>

          {editable ? (
            <button
              type="button"
              onClick={addPublication}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50"
            >
              Add publication
            </button>
          ) : null}
        </div>

        <div className="mt-5 space-y-4">
          {publications.map((publication, index) => (
            <div
              key={`${publication.id ?? "publication"}-${index}`}
              className="rounded-xl border border-stone-200 bg-stone-50 p-4"
            >
              <div className="mb-4 flex items-center justify-between">
                <h4 className="font-medium text-stone-900">
                  Publication {index + 1}
                </h4>

                {editable && publications.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => removePublication(index)}
                    className="text-sm font-medium text-red-700"
                  >
                    Remove
                  </button>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field label="Title">
                    <input
                      disabled={!editable}
                      className={fieldClassName(!editable)}
                      value={publication.title}
                      onChange={(event) =>
                        updatePublication(index, "title", event.target.value)
                      }
                    />
                  </Field>
                </div>

                <Field label="Journal">
                  <input
                    disabled={!editable}
                    className={fieldClassName(!editable)}
                    value={publication.journal}
                    onChange={(event) =>
                      updatePublication(index, "journal", event.target.value)
                    }
                  />
                </Field>

                <Field label="Year">
                  <input
                    disabled={!editable}
                    type="number"
                    min={1900}
                    max={2100}
                    className={fieldClassName(!editable)}
                    value={publication.year}
                    onChange={(event) =>
                      updatePublication(
                        index,
                        "year",
                        Number(event.target.value),
                      )
                    }
                  />
                </Field>

                <Field label="DOI">
                  <input
                    disabled={!editable}
                    className={fieldClassName(!editable)}
                    value={publication.doi ?? ""}
                    onChange={(event) =>
                      updatePublication(index, "doi", event.target.value)
                    }
                  />
                </Field>

                <Field label="Publication URL">
                  <input
                    disabled={!editable}
                    type="url"
                    placeholder="https://..."
                    className={fieldClassName(!editable)}
                    value={publication.url ?? ""}
                    onChange={(event) =>
                      updatePublication(index, "url", event.target.value)
                    }
                  />
                </Field>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className={sectionClassName()}>
        <h3 className="text-lg font-semibold text-stone-900">
          7. Curriculum Vitae
        </h3>

        <p className="mt-1 text-sm text-stone-500">
          Upload your current academic CV in PDF, DOC, or DOCX format. Maximum
          file size: 20 MB.
        </p>

        {activeCv ? (
          <div className="mt-5 flex flex-col gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium text-stone-900">
                {activeCv.originalFilename}
              </p>
              <p className="text-sm text-stone-500">Current CV</p>
            </div>

            <button
              type="button"
              onClick={() => void openCv()}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50"
            >
              View CV
            </button>
          </div>
        ) : null}

        {editable ? (
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <input
                type="file"
                accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(event) => setCvFile(event.target.files?.[0] ?? null)}
                className="block w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-700"
              />
            </div>

            <button
              type="button"
              disabled={!cvFile || uploadingCv}
              onClick={() => void uploadCv()}
              className="rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {uploadingCv
                ? "Uploading..."
                : activeCv
                  ? "Replace CV"
                  : "Upload CV"}
            </button>
          </div>
        ) : null}
      </section>

      <section className={sectionClassName()}>
        <h3 className="text-lg font-semibold text-stone-900">
          8. Declarations
        </h3>

        <div className="mt-5 space-y-4">
          <Declaration
            disabled={!editable}
            checked={form.conflictOfInterestAccepted}
            onChange={(checked) =>
              updateForm("conflictOfInterestAccepted", checked)
            }
          >
            I agree to disclose any actual or potential conflicts of interest
            that may affect my impartiality as a reviewer.
          </Declaration>

          <Declaration
            disabled={!editable}
            checked={form.confidentialityAccepted}
            onChange={(checked) =>
              updateForm("confidentialityAccepted", checked)
            }
          >
            I agree to maintain the confidentiality of manuscripts, editorial
            correspondence, and all unpublished material received through the
            peer-review process.
          </Declaration>

          <Declaration
            disabled={!editable}
            checked={form.responsibleAiAccepted}
            onChange={(checked) => updateForm("responsibleAiAccepted", checked)}
          >
            I agree to comply with the journal's responsible use of artificial
            intelligence requirements during peer review.
          </Declaration>

          <Declaration
            disabled={!editable}
            checked={form.informationAccuracyConfirmed}
            onChange={(checked) =>
              updateForm("informationAccuracyConfirmed", checked)
            }
          >
            I confirm that the information provided in this application is
            accurate and complete to the best of my knowledge.
          </Declaration>
        </div>
      </section>

      <div className="sticky bottom-4 z-10 flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white/95 p-4 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-stone-500">
          {editable
            ? "Save your draft before leaving this page."
            : `Application status: ${formatStatus(application.status)}`}
        </div>

        <div className="flex flex-wrap gap-3">
          {application.status === "WITHDRAWN" ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void reopenApplication()}
              className="rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "Reopening..." : "Reopen application"}
            </button>
          ) : null}

          {editable ? (
            <>
              <button
                type="button"
                disabled={saving || submitting}
                onClick={() => void saveDraft()}
                className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save draft"}
              </button>

              <button
                type="button"
                disabled={saving || submitting || uploadingCv}
                onClick={() => void submitApplication()}
                className="rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
              >
                {submitting
                  ? "Submitting..."
                  : application.status === "MORE_INFORMATION_REQUIRED"
                    ? "Resubmit application"
                    : "Submit application"}
              </button>
            </>
          ) : null}

          {[
            "DRAFT",
            "SUBMITTED",
            "UNDER_REVIEW",
            "MORE_INFORMATION_REQUIRED",
          ].includes(application.status) ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void withdrawApplication()}
              className="rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              Withdraw
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-stone-700">
        {label}
      </span>
      {children}
    </label>
  );
}

function Declaration({
  checked,
  disabled,
  onChange,
  children,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex items-start gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm leading-6 text-stone-700">
      <input
        type="checkbox"
        disabled={disabled}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-4 w-4 shrink-0 accent-stone-900"
      />
      <span>{children}</span>
    </label>
  );
}
