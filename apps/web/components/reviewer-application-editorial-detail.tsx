"use client";

import Link from "next/link";
import { ArrowLeft, CheckCircle2, ExternalLink, FileText } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PERMISSIONS } from "@jms/shared";
import { AppShell } from "./app-shell";
import { useAuth } from "../lib/auth";

type ApplicationStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "MORE_INFORMATION_REQUIRED"
  | "APPROVED"
  | "REJECTED"
  | "WITHDRAWN";

type JelCode = {
  id: string;
  code: string;
  label: string;
};

type ApplicationJel = {
  jelCodeId: string;
  expertiseLevel: string;
  jelCode?: JelCode;
};

type Publication = {
  id: string;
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
};

type ReviewerApplication = {
  journalId: string | null;
  journal?: { name: string } | null;
  id: string;
  status: ApplicationStatus;

  firstName: string;
  lastName: string;
  fullName: string;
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
  previousReviewExperience?: boolean;
  journalsReviewed?: string[];
  biography?: string | null;

  conflictOfInterestAccepted?: boolean;
  confidentialityAccepted?: boolean;
  responsibleAiAccepted?: boolean;
  informationAccuracyConfirmed?: boolean;

  identityVerified: boolean;
  affiliationVerified: boolean;
  scholarlyProfileVerified: boolean;
  publicationsVerified: boolean;
  expertiseVerified: boolean;
  verificationNote?: string | null;

  submittedAt?: string | null;
  reviewedAt?: string | null;
  decisionNote?: string | null;

  jelCodes?: ApplicationJel[];
  representativePublications?: Publication[];
  documents?: ApplicationDocument[];

  reviewedBy?: {
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
  } | null;

  reviewer?: {
    id: string;
    active: boolean;
    blacklisted: boolean;
  } | null;
};

type VerificationState = {
  identityVerified: boolean;
  affiliationVerified: boolean;
  scholarlyProfileVerified: boolean;
  publicationsVerified: boolean;
  expertiseVerified: boolean;
  verificationNote: string;
};

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => undefined);

  if (!response.ok) {
    if (payload && typeof payload === "object" && "message" in payload) {
      const message = (payload as { message: unknown }).message;

      throw new Error(
        Array.isArray(message)
          ? message.map(String).join(" ")
          : String(message),
      );
    }

    throw new Error("Request failed.");
  }

  return payload as T;
}

function formatStatus(status: string) {
  return status
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatDate(value?: string | null) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function ReviewerApplicationEditorialDetail({
  applicationId,
}: {
  applicationId: string;
}) {
  const { accessToken, authFetch, user } = useAuth();
  const [journals, setJournals] = useState<Array<{ id: string; name: string }>>(
    [],
  );
  const [legacyJournalId, setLegacyJournalId] = useState("");
  useEffect(() => {
    if (user?.activeRoleKey !== "SYSTEM_ADMINISTRATOR") return;
    let cancelled = false;
    authFetch("/journals")
      .then(parseResponse<Array<{ id: string; name: string }>>)
      .then((items) => {
        if (!cancelled) setJournals(items);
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
  }, [authFetch, user?.activeRoleKey]);

  const [application, setApplication] = useState<ReviewerApplication | null>(
    null,
  );

  const [verification, setVerification] = useState<VerificationState>({
    identityVerified: false,
    affiliationVerified: false,
    scholarlyProfileVerified: false,
    publicationsVerified: false,
    expertiseVerified: false,
    verificationNote: "",
  });

  const [decisionNote, setDecisionNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await authFetch(
      `/reviewer-applications/editorial/${applicationId}`,
    );

    const payload = await parseResponse<ReviewerApplication>(response);

    setApplication(payload);

    setVerification({
      identityVerified: Boolean(payload.identityVerified),
      affiliationVerified: Boolean(payload.affiliationVerified),
      scholarlyProfileVerified: Boolean(payload.scholarlyProfileVerified),
      publicationsVerified: Boolean(payload.publicationsVerified),
      expertiseVerified: Boolean(payload.expertiseVerified),
      verificationNote: payload.verificationNote ?? "",
    });

    setDecisionNote(payload.decisionNote ?? "");
  }, [applicationId, authFetch]);

  useEffect(() => {
    if (!accessToken) return;

    let cancelled = false;

    async function run() {
      try {
        setLoading(true);
        setError(null);

        await load();
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load reviewer application.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void run();

    return () => {
      cancelled = true;
    };
  }, [accessToken, load]);

  const activeCv = useMemo(
    () =>
      application?.documents?.find(
        (document) => document.documentType === "CV",
      ),
    [application],
  );

  const allVerified =
    verification.identityVerified &&
    verification.affiliationVerified &&
    verification.scholarlyProfileVerified &&
    verification.publicationsVerified &&
    verification.expertiseVerified;

  const decisionAllowed =
    application?.status === "SUBMITTED" ||
    application?.status === "UNDER_REVIEW";

  async function runAction(
    path: string,
    method: "PATCH" | "POST",
    body?: unknown,
    successMessage?: string,
  ) {
    try {
      setSaving(true);
      setError(null);
      setMessage(null);

      const response = await authFetch(path, {
        method,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });

      const updated = await parseResponse<ReviewerApplication>(response);

      setApplication(updated);

      if (successMessage) {
        setMessage(successMessage);
      }

      await load();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update reviewer application.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveVerification() {
    await runAction(
      `/reviewer-applications/${applicationId}/verification`,
      "PATCH",
      verification,
      "Verification assessment saved.",
    );
  }

  async function openCv() {
    try {
      setError(null);

      const response = await authFetch(
        `/reviewer-applications/editorial/${applicationId}/cv/signed-url`,
      );

      const payload = await parseResponse<{
        url?: string;
        signedUrl?: string;
      }>(response);

      const url = payload.url ?? payload.signedUrl;

      if (!url) {
        throw new Error("CV URL was not returned.");
      }

      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to open CV.");
    }
  }

  async function approve() {
    if (
      !window.confirm(
        "Approve this application and grant the REVIEWER role to this user?",
      )
    ) {
      return;
    }

    await runAction(
      `/reviewer-applications/${applicationId}/approve`,
      "PATCH",
      {
        note: decisionNote.trim() || undefined,
      },
      "Reviewer application approved successfully.",
    );
  }

  async function reject() {
    const note = decisionNote.trim();

    if (!note) {
      setError("A decision note is required when rejecting an application.");
      return;
    }

    if (!window.confirm("Reject this reviewer application?")) {
      return;
    }

    await runAction(
      `/reviewer-applications/${applicationId}/reject`,
      "PATCH",
      { note },
      "Reviewer application rejected.",
    );
  }

  async function requestInformation() {
    const note = decisionNote.trim();

    if (!note) {
      setError("Please explain what additional information is required.");
      return;
    }

    await runAction(
      `/reviewer-applications/${applicationId}/request-information`,
      "PATCH",
      { note },
      "Additional information requested from the applicant.",
    );
  }

  return (
    <AppShell
      title="Reviewer application"
      crumb="Editorial"
      requiredPermission={PERMISSIONS.reviewersManage}
    >
      {loading ? (
        <div className="h-48 animate-pulse bg-white shadow-sm" />
      ) : error && !application ? (
        <div className="border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      ) : application ? (
        <div className="mx-auto max-w-6xl space-y-6">
          <div>
            <Link
              href="/editor/reviewer-applications"
              className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-950"
            >
              <ArrowLeft size={16} />
              Reviewer applications
            </Link>
          </div>

          <section className="border border-stone-200 bg-white p-4 text-sm">
            <p className="font-semibold">
              Journal:{" "}
              {application.journal?.name ?? "Legacy application — not linked"}
            </p>
            {!application.journalId &&
            user?.activeRoleKey === "SYSTEM_ADMINISTRATOR" ? (
              <div className="mt-3 space-y-3">
                <p>
                  Link only after verifying the intended journal. An older
                  approval will return to Under Review and requires a new
                  journal-specific approval.
                </p>
                <select
                  aria-label="Verified legacy application journal"
                  value={legacyJournalId}
                  onChange={(event) => setLegacyJournalId(event.target.value)}
                  className="w-full border p-2"
                >
                  <option value="">Select verified journal</option>
                  {journals.map((journal) => (
                    <option key={journal.id} value={journal.id}>
                      {journal.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!legacyJournalId || saving}
                  className="border px-3 py-2 disabled:opacity-50"
                  onClick={async () => {
                    if (
                      !window.confirm(
                        "Confirm that you verified this application's intended journal. A prior approval will require a new decision.",
                      )
                    )
                      return;
                    setSaving(true);
                    setError(null);
                    try {
                      await parseResponse(
                        await authFetch(
                          `/reviewer-applications/${applicationId}/journal`,
                          {
                            method: "PATCH",
                            body: JSON.stringify({
                              journalId: legacyJournalId,
                            }),
                          },
                        ),
                      );
                      await load();
                      setMessage(
                        "Journal linked. Review the application before approving.",
                      );
                    } catch (err) {
                      setError(
                        err instanceof Error
                          ? err.message
                          : "Unable to link journal.",
                      );
                    } finally {
                      setSaving(false);
                    }
                  }}
                >
                  Link verified journal
                </button>
              </div>
            ) : null}
          </section>
          <div className="flex flex-col gap-4 border-b border-stone-200 pb-5 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-2xl font-semibold text-stone-950">
                {application.fullName}
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                {application.academicTitle || "Reviewer candidate"}
                {application.institution ? ` · ${application.institution}` : ""}
              </p>
            </div>

            <div className="text-right">
              <span className="inline-flex rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-700">
                {formatStatus(application.status)}
              </span>
              <p className="mt-2 text-xs text-stone-500">
                Submitted {formatDate(application.submittedAt)}
              </p>
            </div>
          </div>

          {message ? (
            <div className="border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {message}
            </div>
          ) : null}

          {error ? (
            <div className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <Section
                title="Applicant profile"
                description="Academic and institutional information supplied by the applicant."
              >
                <div className="grid gap-5 sm:grid-cols-2">
                  <Info label="Email" value={application.email} />
                  <Info
                    label="Institutional email"
                    value={application.institutionalEmail}
                  />
                  <Info label="Institution" value={application.institution} />
                  <Info label="Department" value={application.department} />
                  <Info
                    label="Academic title"
                    value={application.academicTitle}
                  />
                  <Info
                    label="Highest degree"
                    value={application.highestAcademicDegree}
                  />
                  <Info label="Country" value={application.country} />
                  <Info
                    label="Years of research experience"
                    value={
                      application.yearsResearchExperience !== null &&
                      application.yearsResearchExperience !== undefined
                        ? String(application.yearsResearchExperience)
                        : null
                    }
                  />
                </div>

                {application.biography ? (
                  <div className="mt-5 border-t border-stone-200 pt-5">
                    <Info label="Biography" value={application.biography} />
                  </div>
                ) : null}
              </Section>

              <Section
                title="Scholarly identity"
                description="Research identifiers and external scholarly profiles."
              >
                <div className="grid gap-5 sm:grid-cols-2">
                  <ExternalInfo
                    label="ORCID"
                    value={application.orcid}
                    url={
                      application.orcid
                        ? `https://orcid.org/${application.orcid}`
                        : null
                    }
                  />

                  <Info
                    label="Scopus Author ID"
                    value={application.scopusAuthorId}
                  />

                  <Info
                    label="Web of Science ResearcherID"
                    value={application.wosResearcherId}
                  />

                  <ExternalInfo
                    label="Google Scholar"
                    value={application.googleScholarUrl}
                    url={application.googleScholarUrl}
                  />

                  <ExternalInfo
                    label="Institutional profile"
                    value={application.institutionalProfileUrl}
                    url={application.institutionalProfileUrl}
                  />
                </div>
              </Section>

              <Section
                title="Research expertise"
                description="Research interests, keywords and JEL classification."
              >
                <Info
                  label="Research interests"
                  value={application.researchInterests?.join(", ")}
                />

                <div className="mt-5">
                  <Info
                    label="Keywords"
                    value={application.keywords?.join(", ")}
                  />
                </div>

                <div className="mt-6 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                    JEL expertise
                  </p>

                  {application.jelCodes?.length ? (
                    application.jelCodes.map((entry) => (
                      <div
                        key={entry.jelCodeId}
                        className="flex flex-col gap-2 border border-stone-200 bg-stone-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <span className="font-semibold text-stone-950">
                            {entry.jelCode?.code || "JEL"}
                          </span>
                          <span className="ml-2 text-sm text-stone-600">
                            {entry.jelCode?.label || ""}
                          </span>
                        </div>

                        <span className="text-xs font-semibold text-stone-600">
                          {formatStatus(entry.expertiseLevel)}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-stone-500">
                      No JEL codes provided.
                    </p>
                  )}
                </div>
              </Section>

              <Section
                title="Publication and review record"
                description="Selected publications and previous reviewing experience."
              >
                <div className="grid gap-5 sm:grid-cols-2">
                  <Info
                    label="Peer-reviewed publications"
                    value={
                      application.peerReviewedPublications !== null &&
                      application.peerReviewedPublications !== undefined
                        ? String(application.peerReviewedPublications)
                        : null
                    }
                  />

                  <Info
                    label="Previous review experience"
                    value={application.previousReviewExperience ? "Yes" : "No"}
                  />
                </div>

                {application.journalsReviewed?.length ? (
                  <div className="mt-5">
                    <Info
                      label="Journals reviewed"
                      value={application.journalsReviewed.join(", ")}
                    />
                  </div>
                ) : null}

                <div className="mt-6 space-y-4">
                  {application.representativePublications?.length ? (
                    application.representativePublications.map(
                      (publication) => (
                        <div
                          key={publication.id}
                          className="border border-stone-200 bg-stone-50 p-4"
                        >
                          <h4 className="font-semibold text-stone-950">
                            {publication.title}
                          </h4>

                          <p className="mt-1 text-sm text-stone-600">
                            {publication.journal}
                            {publication.year ? ` · ${publication.year}` : ""}
                          </p>

                          {publication.doi ? (
                            <a
                              href={`https://doi.org/${publication.doi}`}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-stone-700 hover:underline"
                            >
                              DOI: {publication.doi}
                              <ExternalLink size={12} />
                            </a>
                          ) : publication.url ? (
                            <a
                              href={publication.url}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-stone-700 hover:underline"
                            >
                              Open publication
                              <ExternalLink size={12} />
                            </a>
                          ) : null}
                        </div>
                      ),
                    )
                  ) : (
                    <p className="text-sm text-stone-500">
                      No representative publications provided.
                    </p>
                  )}
                </div>
              </Section>

              <Section
                title="Supporting documentation"
                description="Documents supplied with the reviewer application."
              >
                {activeCv ? (
                  <div className="flex flex-col gap-3 border border-stone-200 bg-stone-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <FileText size={20} className="text-stone-500" />

                      <div>
                        <p className="font-medium text-stone-950">
                          {activeCv.originalFilename}
                        </p>
                        <p className="text-xs text-stone-500">Academic CV</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void openCv()}
                      className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                    >
                      View CV
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-stone-500">No CV available.</p>
                )}
              </Section>

              <Section
                title="Applicant declarations"
                description="Declarations accepted at the time of submission."
              >
                <div className="space-y-3">
                  <Declaration
                    checked={application.conflictOfInterestAccepted}
                    label="Conflict of interest declaration"
                  />
                  <Declaration
                    checked={application.confidentialityAccepted}
                    label="Reviewer confidentiality obligations"
                  />
                  <Declaration
                    checked={application.responsibleAiAccepted}
                    label="Responsible use of artificial intelligence"
                  />
                  <Declaration
                    checked={application.informationAccuracyConfirmed}
                    label="Accuracy and completeness of submitted information"
                  />
                </div>
              </Section>
            </div>

            <div className="space-y-6">
              <Section
                title="Editorial verification"
                description="Verify the candidate before making the editorial decision."
              >
                <div className="space-y-4">
                  <VerificationCheck
                    label="Identity verified"
                    checked={verification.identityVerified}
                    disabled={!decisionAllowed}
                    onChange={(checked) =>
                      setVerification((current) => ({
                        ...current,
                        identityVerified: checked,
                      }))
                    }
                  />

                  <VerificationCheck
                    label="Affiliation verified"
                    checked={verification.affiliationVerified}
                    disabled={!decisionAllowed}
                    onChange={(checked) =>
                      setVerification((current) => ({
                        ...current,
                        affiliationVerified: checked,
                      }))
                    }
                  />

                  <VerificationCheck
                    label="Scholarly profile verified"
                    checked={verification.scholarlyProfileVerified}
                    disabled={!decisionAllowed}
                    onChange={(checked) =>
                      setVerification((current) => ({
                        ...current,
                        scholarlyProfileVerified: checked,
                      }))
                    }
                  />

                  <VerificationCheck
                    label="Publications verified"
                    checked={verification.publicationsVerified}
                    disabled={!decisionAllowed}
                    onChange={(checked) =>
                      setVerification((current) => ({
                        ...current,
                        publicationsVerified: checked,
                      }))
                    }
                  />

                  <VerificationCheck
                    label="Expertise verified"
                    checked={verification.expertiseVerified}
                    disabled={!decisionAllowed}
                    onChange={(checked) =>
                      setVerification((current) => ({
                        ...current,
                        expertiseVerified: checked,
                      }))
                    }
                  />

                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                      Verification note
                    </label>

                    <textarea
                      rows={4}
                      disabled={!decisionAllowed}
                      value={verification.verificationNote}
                      onChange={(event) =>
                        setVerification((current) => ({
                          ...current,
                          verificationNote: event.target.value,
                        }))
                      }
                      className="mt-2 w-full rounded-md border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-100"
                    />
                  </div>

                  {decisionAllowed ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void saveVerification()}
                      className="w-full rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-50"
                    >
                      Save verification
                    </button>
                  ) : null}

                  {allVerified ? (
                    <div className="flex items-start gap-2 border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                      <CheckCircle2 size={17} className="mt-0.5 shrink-0" />
                      All verification checks are complete.
                    </div>
                  ) : decisionAllowed ? (
                    <div className="border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                      Complete the verification checklist before approving the
                      reviewer.
                    </div>
                  ) : null}
                </div>
              </Section>

              <Section
                title="Editorial decision"
                description="Manage the reviewer application workflow."
              >
                <div className="space-y-3">
                  {application.status === "SUBMITTED" ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void runAction(
                          `/reviewer-applications/${applicationId}/under-review`,
                          "PATCH",
                          undefined,
                          "Application moved under review.",
                        )
                      }
                      className="w-full rounded-md bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
                    >
                      Mark under review
                    </button>
                  ) : null}

                  {decisionAllowed ? (
                    <>
                      <div>
                        <label className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                          Decision note
                        </label>

                        <textarea
                          rows={5}
                          value={decisionNote}
                          onChange={(event) =>
                            setDecisionNote(event.target.value)
                          }
                          placeholder="Editorial note or instructions to the applicant..."
                          className="mt-2 w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void requestInformation()}
                        className="w-full rounded-md border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                      >
                        Request information
                      </button>

                      <button
                        type="button"
                        disabled={saving || !allVerified}
                        onClick={() => void approve()}
                        className="w-full rounded-md bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Approve reviewer
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void reject()}
                        className="w-full rounded-md border border-red-300 bg-white px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        Reject application
                      </button>
                    </>
                  ) : (
                    <div className="text-sm text-stone-600">
                      Current status:{" "}
                      <strong>{formatStatus(application.status)}</strong>
                    </div>
                  )}
                </div>
              </Section>

              {application.decisionNote ? (
                <Section
                  title="Decision record"
                  description="Recorded editorial decision information."
                >
                  <Info
                    label="Decision note"
                    value={application.decisionNote}
                  />

                  <div className="mt-4">
                    <Info
                      label="Reviewed"
                      value={formatDate(application.reviewedAt)}
                    />
                  </div>
                </Section>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border border-stone-200 bg-white shadow-sm">
      <div className="border-b border-stone-200 px-5 py-4">
        <h3 className="font-semibold text-stone-950">{title}</h3>
        <p className="mt-1 text-sm text-stone-500">{description}</p>
      </div>

      <div className="p-5">{children}</div>
    </section>
  );
}

function Info({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
        {label}
      </p>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-stone-900">
        {value || "—"}
      </p>
    </div>
  );
}

function ExternalInfo({
  label,
  value,
  url,
}: {
  label: string;
  value?: string | null;
  url?: string | null;
}) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
        {label}
      </p>

      {value && url ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex items-center gap-1 break-all text-sm font-medium text-stone-900 hover:underline"
        >
          {value}
          <ExternalLink size={13} />
        </a>
      ) : (
        <p className="mt-2 text-sm text-stone-900">{value || "—"}</p>
      )}
    </div>
  );
}

function Declaration({ checked, label }: { checked?: boolean; label: string }) {
  return (
    <div className="flex items-start gap-3">
      <span
        className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded-full ${
          checked
            ? "bg-emerald-100 text-emerald-700"
            : "bg-stone-100 text-stone-400"
        }`}
      >
        {checked ? <CheckCircle2 size={14} /> : "—"}
      </span>

      <span className="text-sm text-stone-700">{label}</span>
    </div>
  );
}

function VerificationCheck({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 text-sm text-stone-700">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-4 w-4"
      />

      <span>{label}</span>
    </label>
  );
}
