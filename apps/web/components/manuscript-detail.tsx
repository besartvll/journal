"use client";

import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Pencil,
  Play,
  RefreshCw,
  Search,
  Send,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Button, StatusBadge } from "@jms/ui";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { AppShell, DataTable } from "./app-shell";
import {
  ErrorNotice,
  formatStatus,
  formatSubmissionStatus,
  parseResponse,
  statusTone,
} from "./workflow-queue";
import { useAuth } from "../lib/auth";

type Manuscript = {
  id: string;
  manuscriptId: string | null;
  journalId: string;
  title: string;
  abstract: string;
  status: string;
  submissionDate: string | null;
  currentVersion: {
    id: string;
    versionId: string;
    versionNumber: number;
  } | null;
  articleType: { name: string };
  journal: { name: string };
  ethicalDeclarations: string | null;
  fundingInformation: string | null;
  conflictOfInterest: string | null;
  dataAvailability: string | null;
  originalityConfirmed: boolean;
  notUnderReviewElsewhere: boolean;
  keywords: Array<{ keyword: { value: string } }>;
  jelCodes: Array<{ jelCode: { code: string; label: string } }>;
  versions: Array<{
    id: string;
    versionId: string;
    versionNumber: number;
    status: string;
    submittedAt: string;
  }>;
  authors: Array<{
    authorOrder: number;
    isCorresponding: boolean;
    affiliation: string | null;
    firstNameSnapshot: string | null;
    lastNameSnapshot: string | null;
    emailSnapshot: string | null;
    orcidSnapshot: string | null;
    institutionSnapshot: string | null;
    author: { fullName: string; email: string; orcid: string | null };
  }>;
  statusHistory: Array<{
    id: string;
    previousStatus: string | null;
    newStatus: string;
    reason: string | null;
    changedAt: string;
  }>;
};

type ManuscriptFile = {
  id: string;
  versionId: string | null;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  processingStatus: string;
  uploadedAt: string;
};

type ScreeningRecord = {
  id: string;
  versionId: string;
  outcome: string;
  message: string;
  plagiarismNotes: string | null;
  completedAt: string;
};

type EditorAssignment = {
  id: string;
  editorId: string;
  active: boolean;
  assignedAt: string;
  endedAt: string | null;
  notes: string | null;
  editor: {
    id: string;
    fullName: string;
    email: string;
    institution: string | null;
  };
};

type ReviewRound = {
  id: string;
  roundNumber: number;
  status: string;
  requiredReviewCount: number;
  assignments: Array<{
    id: string;
    assignmentId: string;
    reviewerName: string;
    status: string;
    invitationResponse: string;
    invitationResponseDueAt?: string | null;
    reviewDueAt: string | null;
  }>;
};

type ReviewerCandidate = {
  id: string;
  name: string;
  institution: string | null;
  country: string | null;
  expertise: string[];
  currentActiveReviews: number;
  maximumActiveReviews: number;
  available: boolean;
};

type EditorialReviewReport = {
  id: string;
  recommendation: string;
  recommendationCode: string | null;
  overallAssessment: string | null;
  originalityAssessment: string | null;
  methodologyAssessment: string | null;
  literatureReviewAssessment: string | null;
  clarityStructureAssessment: string | null;
  academicContributionAssessment: string | null;
  ethicsConcerns: string | null;
  commentsToAuthors: string;
  confidentialCommentsToEditor: string | null;
  conflictOfInterestDeclaration: string | null;
  draft: boolean;
  submittedAt: string | null;
  lockedAt: string | null;
};

type EditorialReviewPayload = {
  id: string;
  assignmentId: string;
  status: string;
  reviewDueAt: string | null;
  reviewRound: {
    id: string;
    roundNumber: number;
    status: string;
  } | null;
  reviewReports: EditorialReviewReport[];
};

const editorialEvaluationCriteria = [
  "Fit with the journal's scope",
  "Originality and significance",
  "Clarity of research objectives",
  "Theoretical or conceptual foundation",
  "Quality, relevance, and currency of the literature review",
  "Appropriateness and transparency of the research design",
  "Data quality and variable construction",
  "Validity, appropriateness, and transparency of methods and statistical analysis",
  "Robustness and reproducibility",
  "Presentation and interpretation of results",
  "Discussion and connection to prior literature",
  "Conclusions and implications",
  "Ethical compliance, research integrity, and transparency",
  "Quality of tables, figures, and equations",
  "Language, structure, and readability",
  "Accuracy and consistency of references",
  "Use and disclosure of artificial intelligence",
] as const;

const editorialAssessmentGroups: Array<{
  field: keyof Pick<
    EditorialReviewReport,
    | "originalityAssessment"
    | "literatureReviewAssessment"
    | "methodologyAssessment"
    | "clarityStructureAssessment"
    | "academicContributionAssessment"
    | "ethicsConcerns"
  >;
}> = [
  { field: "originalityAssessment" },
  { field: "literatureReviewAssessment" },
  { field: "methodologyAssessment" },
  { field: "clarityStructureAssessment" },
  { field: "academicContributionAssessment" },
  { field: "ethicsConcerns" },
];

function parseEditorialCriteria(report: EditorialReviewReport) {
  const ratings = Array.from(
    { length: editorialEvaluationCriteria.length },
    (_, index) => ({ index, rating: "", comment: "" }),
  );

  for (const group of editorialAssessmentGroups) {
    const raw = report[group.field];
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as Array<{
        index?: number;
        rating?: string;
        comment?: string;
      }>;
      for (const item of parsed) {
        if (
          typeof item.index !== "number" ||
          item.index < 0 ||
          item.index >= ratings.length
        ) {
          continue;
        }
        ratings[item.index] = {
          index: item.index,
          rating: item.rating ?? "",
          comment: item.comment ?? "",
        };
      }
    } catch {
      // Legacy free-text review content remains available in the report fields.
    }
  }

  return ratings;
}

function splitEditorialAuthorComments(value: string) {
  const majorMatch = value.match(
    /\[MAJOR COMMENTS\]\n([\s\S]*?)(?=\n\n\[MINOR COMMENTS\]|$)/,
  );
  const minorMatch = value.match(
    /\[MINOR COMMENTS\]\n([\s\S]*?)(?=\n\n\[RECOMMENDATION RATIONALE\]|$)/,
  );
  const rationaleMatch = value.match(
    /\[RECOMMENDATION RATIONALE\]\n([\s\S]*)$/,
  );

  return {
    major: majorMatch?.[1]?.trim() ?? (value && !majorMatch ? value : ""),
    minor: minorMatch?.[1]?.trim() ?? "",
    rationale: rationaleMatch?.[1]?.trim() ?? "",
  };
}

function humanizeReviewRating(value: string) {
  if (!value) return "Not rated";
  if (value === "NA") return "N/A";
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function ManuscriptDetail({
  manuscriptId,
  editorialView = false,
}: {
  manuscriptId: string;
  editorialView?: boolean;
}) {
  const { accessToken, activeRole, authFetch, hasPermission } = useAuth();
  const [manuscript, setManuscript] = useState<Manuscript | null>(null);
  const [files, setFiles] = useState<ManuscriptFile[]>([]);
  const [screenings, setScreenings] = useState<ScreeningRecord[]>([]);
  const [assignments, setAssignments] = useState<EditorAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const isEditorialWorkspace =
    activeRole === ROLE_KEYS.managingEditor ||
    activeRole === ROLE_KEYS.editorInChief;
  const canScreen =
    isEditorialWorkspace && hasPermission(PERMISSIONS.manuscriptsScreen);
  const canAssign =
    isEditorialWorkspace && hasPermission(PERMISSIONS.manuscriptsAssignEditor);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const loadedManuscript = await parseResponse<Manuscript>(
        await authFetch(`/manuscripts/${manuscriptId}`),
      );
      setManuscript(loadedManuscript);
      if (isEditorialWorkspace) {
        const [loadedFiles, loadedScreenings, loadedAssignments] =
          await Promise.all([
            authFetch(`/files/manuscript/${manuscriptId}`).then(
              parseResponse<ManuscriptFile[]>,
            ),
            authFetch(`/editorial-screening/${manuscriptId}`).then(
              parseResponse<ScreeningRecord[]>,
            ),
            authFetch(`/editor-assignments/manuscript/${manuscriptId}`).then(
              parseResponse<EditorAssignment[]>,
            ),
          ]);
        setFiles(loadedFiles);
        setScreenings(loadedScreenings);
        setAssignments(loadedAssignments);
      } else {
        setFiles([]);
        setScreenings([]);
        setAssignments([]);
      }
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to load manuscript.",
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken, authFetch, isEditorialWorkspace, manuscriptId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <AppShell
      title={manuscript?.manuscriptId ?? "Manuscript"}
      crumb={editorialView ? "Submission screening" : "Workflow"}
      requiredPermission={[
        PERMISSIONS.manuscriptsReadOwn,
        PERMISSIONS.manuscriptsReadAssigned,
        PERMISSIONS.manuscriptsReadAll,
      ]}
    >
      {error ? <ErrorNotice message={error} /> : null}
      {success ? <SuccessNotice message={success} /> : null}
      {loading ? (
        <p className="text-sm text-stone-600" aria-live="polite">
          Loading manuscript and workflow details...
        </p>
      ) : manuscript ? (
        <div className="grid gap-6">
          <nav aria-label="Breadcrumb">
            <Link
              href="/manuscripts"
              className="inline-flex w-fit items-center gap-2 text-sm font-medium text-moss hover:underline"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              {activeRole === ROLE_KEYS.author
                ? "Back to My manuscripts"
                : "Back to Manuscript register"}
            </Link>
          </nav>
          <header className="border-b border-stone-200 pb-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-4xl">
                <p className="text-sm text-stone-500">
                  {manuscript.journal.name} · {manuscript.articleType.name}
                </p>
                <h2 className="mt-1 text-2xl font-semibold text-stone-950">
                  {manuscript.title}
                </h2>
                <p className="mt-3 text-sm leading-6 text-stone-700">
                  {manuscript.abstract}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge tone={statusTone(manuscript.status)}>
                  {formatSubmissionStatus(
                    manuscript.status,
                    manuscript.currentVersion?.versionNumber,
                  )}
                </StatusBadge>
                {activeRole === ROLE_KEYS.author &&
                ["DRAFT", "RETURNED_FOR_TECHNICAL_CORRECTIONS"].includes(
                  manuscript.status,
                ) ? (
                  <Link
                    href={`/manuscripts/new?draft=${manuscript.id}`}
                    className="inline-flex h-10 items-center gap-2 rounded-md border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 hover:bg-stone-50"
                  >
                    <Pencil size={16} aria-hidden="true" /> Edit draft
                  </Link>
                ) : null}
              </div>
            </div>
          </header>

          <ManuscriptMetadata manuscript={manuscript} />

          {activeRole !== ROLE_KEYS.reviewer && manuscript.authors.length ? (
            <AuthorList manuscript={manuscript} />
          ) : null}

          {isEditorialWorkspace ? (
            <>
              <DeclarationDetails manuscript={manuscript} />
              <ManuscriptFiles files={files} />
              <VersionHistory manuscript={manuscript} />
              <EditorialActions
                manuscript={manuscript}
                screenings={screenings}
                assignments={assignments}
                canScreen={canScreen}
                canAssign={canAssign}
                reload={load}
                onSuccess={setSuccess}
              />
              <ScreeningHistory screenings={screenings} />
            </>
          ) : null}

          {activeRole === ROLE_KEYS.handlingEditor ? (
            <HandlingEditorActions manuscript={manuscript} reload={load} />
          ) : null}

          {activeRole !== ROLE_KEYS.reviewer ? (
            <Timeline manuscript={manuscript} />
          ) : null}
        </div>
      ) : null}
    </AppShell>
  );
}

function SuccessNotice({ message }: { message: string }) {
  return (
    <section
      role="status"
      className="mb-4 border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
    >
      {message}
    </section>
  );
}

function ManuscriptMetadata({ manuscript }: { manuscript: Manuscript }) {
  return (
    <section className="border-y border-stone-200 py-5">
      <h3 className="text-base font-semibold text-stone-950">
        Submission metadata
      </h3>
      <dl className="mt-4 grid gap-x-8 gap-y-4 text-sm md:grid-cols-2">
        <DetailItem
          label="Manuscript ID"
          value={manuscript.manuscriptId ?? "Draft"}
        />
        <DetailItem label="Article type" value={manuscript.articleType.name} />
        <DetailItem
          label="Current status"
          value={formatSubmissionStatus(
            manuscript.status,
            manuscript.currentVersion?.versionNumber,
          )}
        />
        <DetailItem
          label="Submitted"
          value={
            manuscript.submissionDate
              ? new Date(manuscript.submissionDate).toLocaleString()
              : "Not submitted"
          }
        />
        <DetailItem
          label="Keywords"
          value={
            manuscript.keywords
              .map((entry) => entry.keyword.value)
              .join(", ") || "None provided"
          }
        />
        <DetailItem
          label="JEL classifications"
          value={
            manuscript.jelCodes
              .map((entry) => `${entry.jelCode.code} - ${entry.jelCode.label}`)
              .join(", ") || "None provided"
          }
        />
      </dl>
    </section>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-medium text-stone-600">{label}</dt>
      <dd className="mt-1 text-stone-950">{value}</dd>
    </div>
  );
}

function DeclarationDetails({ manuscript }: { manuscript: Manuscript }) {
  const declarations: Array<[string, string | null]> = [
    ["Ethical declarations", manuscript.ethicalDeclarations],
    ["Funding information", manuscript.fundingInformation],
    ["Conflict of interest", manuscript.conflictOfInterest],
    ["Data availability", manuscript.dataAvailability],
    [
      "Originality and author approval",
      manuscript.originalityConfirmed ? "Confirmed" : "Not confirmed",
    ],
    [
      "Not under review elsewhere",
      manuscript.notUnderReviewElsewhere ? "Confirmed" : "Not confirmed",
    ],
  ];
  return (
    <section>
      <h3 className="text-base font-semibold text-stone-950">Declarations</h3>
      <dl className="mt-3 grid gap-x-8 gap-y-4 text-sm md:grid-cols-2">
        {declarations.map(([label, value]) => (
          <DetailItem
            key={label}
            label={label}
            value={value || "Not provided"}
          />
        ))}
      </dl>
    </section>
  );
}

function ManuscriptFiles({ files }: { files: ManuscriptFile[] }) {
  const { authFetch } = useAuth();
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function download(file: ManuscriptFile) {
    setBusyFileId(file.id);
    setError(null);
    try {
      const payload = await parseResponse<{ url: string }>(
        await authFetch(`/files/${file.id}/signed-url`),
      );
      const link = document.createElement("a");
      link.href = payload.url;
      link.rel = "noopener noreferrer";
      link.target = "_blank";
      link.click();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to open file.",
      );
    } finally {
      setBusyFileId(null);
    }
  }

  return (
    <section>
      <h3 className="text-base font-semibold text-stone-950">
        Submission files
      </h3>
      {error ? (
        <div className="mt-3">
          <ErrorNotice message={error} />
        </div>
      ) : null}
      {files.length ? (
        <div className="mt-3 overflow-x-auto border border-stone-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-stone-50 text-xs uppercase text-stone-500">
              <tr>
                <th className="px-4 py-3">File</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Uploaded</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {files.map((file) => (
                <tr key={file.id} className="border-t border-stone-100">
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-2 font-medium text-stone-900">
                      <FileText size={16} aria-hidden="true" />
                      {file.originalFilename}
                    </span>
                    <span className="text-xs text-stone-500">
                      {formatFileSize(file.sizeBytes)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-stone-700">
                    {formatStatus(file.category)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={statusTone(file.processingStatus)}>
                      {formatStatus(file.processingStatus)}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-stone-600">
                    {new Date(file.uploadedAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busyFileId === file.id}
                      onClick={() => void download(file)}
                    >
                      <Download size={15} aria-hidden="true" />
                      {busyFileId === file.id ? "Opening" : "Open"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-3 text-sm text-stone-600">
          No active files are available for this manuscript.
        </p>
      )}
    </section>
  );
}

function VersionHistory({ manuscript }: { manuscript: Manuscript }) {
  return (
    <section>
      <h3 className="text-base font-semibold text-stone-950">
        Submission versions
      </h3>
      <ol className="mt-3 grid gap-2 text-sm">
        {manuscript.versions.map((version) => (
          <li
            key={version.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 py-2"
          >
            <span>
              <strong className="text-stone-900">{version.versionId}</strong>
              <span className="ml-2 text-stone-600">
                {new Date(version.submittedAt).toLocaleString()}
              </span>
            </span>
            <span className="flex items-center gap-2">
              {version.id === manuscript.currentVersion?.id ? (
                <span className="text-xs font-semibold text-emerald-800">
                  Current
                </span>
              ) : null}
              <StatusBadge tone={statusTone(version.status)}>
                {formatStatus(version.status)}
              </StatusBadge>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ScreeningHistory({ screenings }: { screenings: ScreeningRecord[] }) {
  if (!screenings.length) return null;
  return (
    <section>
      <h3 className="text-base font-semibold text-stone-950">
        Screening history
      </h3>
      <ol className="mt-3 grid gap-3">
        {screenings.map((screening) => (
          <li key={screening.id} className="border-b border-stone-200 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusBadge tone={statusTone(screening.outcome)}>
                {formatStatus(screening.outcome)}
              </StatusBadge>
              <time className="text-xs text-stone-500">
                {new Date(screening.completedAt).toLocaleString()}
              </time>
            </div>
            <p className="mt-2 text-sm text-stone-800">{screening.message}</p>
            {screening.plagiarismNotes ? (
              <p className="mt-1 text-xs text-stone-600">
                Plagiarism notes: {screening.plagiarismNotes}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AuthorList({ manuscript }: { manuscript: Manuscript }) {
  return (
    <section>
      <h3 className="text-base font-semibold text-stone-950">Authors</h3>
      <dl className="mt-3 grid gap-2 md:grid-cols-2">
        {manuscript.authors.map((entry) => (
          <div
            key={`${entry.authorOrder}-${entry.emailSnapshot ?? entry.author.email}`}
            className="border-b border-stone-200 pb-3 text-sm"
          >
            <dt className="font-medium text-stone-900">
              {entry.authorOrder}.{" "}
              {entry.firstNameSnapshot && entry.lastNameSnapshot
                ? `${entry.firstNameSnapshot} ${entry.lastNameSnapshot}`
                : entry.author.fullName}
              {entry.isCorresponding ? " (Corresponding Author)" : ""}
            </dt>
            <dd className="text-stone-600">
              {entry.emailSnapshot ?? entry.author.email}
              {" - "}
              {entry.institutionSnapshot ??
                entry.affiliation ??
                "No affiliation"}
              {(entry.orcidSnapshot ?? entry.author.orcid)
                ? ` · ORCID ${entry.orcidSnapshot ?? entry.author.orcid}`
                : ""}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function EditorialActions({
  manuscript,
  screenings,
  assignments,
  canScreen,
  canAssign,
  reload,
  onSuccess,
}: {
  manuscript: Manuscript;
  screenings: ScreeningRecord[];
  assignments: EditorAssignment[];
  canScreen: boolean;
  canAssign: boolean;
  reload: () => Promise<void>;
  onSuccess: (message: string) => void;
}) {
  const activeAssignment = assignments.find((assignment) => assignment.active);
  const actionMode = editorialActionMode(
    manuscript.status,
    canScreen,
    canAssign,
    Boolean(activeAssignment),
  );
  if (actionMode === "screen") {
    return (
      <ScreeningForm
        manuscript={manuscript}
        reload={reload}
        onSuccess={onSuccess}
      />
    );
  }
  if (actionMode === "assign") {
    return (
      <EditorAssignmentForm
        manuscript={manuscript}
        reload={reload}
        onSuccess={onSuccess}
      />
    );
  }
  if (actionMode === "active-assignment" && activeAssignment) {
    return <ActiveEditorAssignment assignment={activeAssignment} />;
  }
  return (
    <section className="border-y border-stone-200 py-5">
      <h3 className="text-base font-semibold text-stone-950">
        Screening actions
      </h3>
      <p className="mt-2 text-sm text-stone-600">
        {workflowActionMessage(manuscript.status, screenings.length)}
      </p>
    </section>
  );
}

export function editorialActionMode(
  status: string,
  canScreen: boolean,
  canAssign: boolean,
  hasActiveAssignment: boolean,
) {
  if (hasActiveAssignment) return "active-assignment" as const;
  if (canScreen && ["SUBMITTED", "ADMINISTRATIVE_CHECK"].includes(status)) {
    return "screen" as const;
  }
  if (canAssign && status === "AWAITING_EDITOR_ASSIGNMENT") {
    return "assign" as const;
  }
  return "read-only" as const;
}

const screeningChecks = [
  ["completenessPassed", "Submission is complete"],
  ["scopePassed", "Within journal scope"],
  ["anonymizationPassed", "Anonymization verified"],
  ["ethicsPassed", "Ethics declarations checked"],
  ["conflictPassed", "Conflict declaration checked"],
  ["plagiarismPassed", "Plagiarism information checked"],
  ["filesPassed", "Required files complete"],
  ["formattingPassed", "Formatting acceptable"],
] as const;

function ScreeningForm({
  manuscript,
  reload,
  onSuccess,
}: {
  manuscript: Manuscript;
  reload: () => Promise<void>;
  onSuccess: (message: string) => void;
}) {
  const { authFetch } = useAuth();
  const [checks, setChecks] = useState<Record<string, boolean>>(
    Object.fromEntries(screeningChecks.map(([key]) => [key, false])),
  );
  const [message, setMessage] = useState("");
  const [plagiarismNotes, setPlagiarismNotes] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function complete(
    outcome: "RETURN_FOR_CORRECTION" | "PROCEED_TO_REVIEW" | "DESK_REJECT",
  ) {
    setError(null);
    if (!message.trim()) {
      setError("Enter screening comments or a reason before continuing.");
      return;
    }
    if (
      outcome === "PROCEED_TO_REVIEW" &&
      screeningChecks.some(([key]) => !checks[key])
    ) {
      setError("Complete every screening check before passing screening.");
      return;
    }
    setBusyAction(outcome);
    try {
      await parseResponse(
        await authFetch("/editorial-screening", {
          method: "POST",
          body: JSON.stringify({
            manuscriptId: manuscript.id,
            ...checks,
            outcome,
            message,
            plagiarismNotes,
          }),
        }),
      );
      await reload();
      onSuccess(
        outcome === "RETURN_FOR_CORRECTION"
          ? "Manuscript returned to the Author for correction."
          : outcome === "DESK_REJECT"
            ? "Manuscript desk rejected."
            : "Screening passed. Select a Handling Editor to continue.",
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Screening failed.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <section className="border-y border-stone-200 bg-white py-5">
      <h3 className="text-base font-semibold text-stone-950">
        Screening actions
      </h3>
      <p className="mt-1 text-sm text-stone-600">
        Review the submission evidence above, record the checks, and choose the
        next workflow action.
      </p>
      {error ? (
        <div className="mt-3">
          <ErrorNotice message={error} />
        </div>
      ) : null}
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {screeningChecks.map(([key, label]) => (
          <label
            key={key}
            className="flex items-center gap-3 text-sm text-stone-700"
          >
            <input
              type="checkbox"
              className="size-4 w-auto"
              checked={checks[key]}
              disabled={Boolean(busyAction)}
              onChange={(event) =>
                setChecks((current) => ({
                  ...current,
                  [key]: event.target.checked,
                }))
              }
            />
            {label}
          </label>
        ))}
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <label className="text-sm font-medium text-stone-700">
          Plagiarism notes
          <input
            className="mt-1"
            value={plagiarismNotes}
            disabled={Boolean(busyAction)}
            onChange={(event) => setPlagiarismNotes(event.target.value)}
          />
        </label>
        <label className="text-sm font-medium text-stone-700">
          Screening comments / reason
          <textarea
            className="mt-1"
            rows={4}
            aria-invalid={Boolean(error && !message.trim())}
            disabled={Boolean(busyAction)}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              if (event.target.value.trim()) setError(null);
            }}
          />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={Boolean(busyAction)}
          onClick={() => void complete("RETURN_FOR_CORRECTION")}
        >
          <RefreshCw size={16} aria-hidden="true" />
          {busyAction === "RETURN_FOR_CORRECTION"
            ? "Returning"
            : "Return for correction"}
        </Button>
        <Button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() => void complete("PROCEED_TO_REVIEW")}
        >
          <CheckCircle2 size={16} aria-hidden="true" />
          {busyAction === "PROCEED_TO_REVIEW"
            ? "Passing screening"
            : "Pass screening"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={Boolean(busyAction)}
          onClick={() => void complete("DESK_REJECT")}
        >
          {busyAction === "DESK_REJECT" ? "Rejecting" : "Desk reject"}
        </Button>
      </div>
    </section>
  );
}

function EditorAssignmentForm({
  manuscript,
  reload,
  onSuccess,
}: {
  manuscript: Manuscript;
  reload: () => Promise<void>;
  onSuccess: (message: string) => void;
}) {
  const { authFetch } = useAuth();
  const [editors, setEditors] = useState<
    Array<{
      id: string;
      fullName: string;
      email: string;
      institution: string | null;
      expertise: string[];
      _count: { editorAssignments: number };
    }>
  >([]);
  const [editorId, setEditorId] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingEditors, setLoadingEditors] = useState(true);

  useEffect(() => {
    authFetch(`/editor-assignments/eligible?journalId=${manuscript.journalId}`)
      .then(parseResponse<typeof editors>)
      .then((payload) => {
        setEditors(payload);
        setEditorId(payload[0]?.id ?? "");
      })
      .catch((reason) =>
        setError(
          reason instanceof Error ? reason.message : "Unable to load editors.",
        ),
      )
      .finally(() => setLoadingEditors(false));
  }, [authFetch, manuscript.journalId]);

  async function assign(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await parseResponse(
        await authFetch(`/editor-assignments/manuscript/${manuscript.id}`, {
          method: "POST",
          body: JSON.stringify({ handlingEditorId: editorId }),
        }),
      );
      await reload();
      onSuccess("Handling Editor assigned successfully.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Assignment failed.");
    } finally {
      setBusy(false);
    }
  }

  const normalizedQuery = query.trim().toLowerCase();
  const visibleEditors = useMemo(
    () =>
      normalizedQuery
        ? editors.filter((editor) =>
            [
              editor.fullName,
              editor.email,
              editor.institution ?? "",
              ...editor.expertise,
            ]
              .join(" ")
              .toLowerCase()
              .includes(normalizedQuery),
          )
        : editors,
    [editors, normalizedQuery],
  );

  useEffect(() => {
    if (!visibleEditors.some((editor) => editor.id === editorId)) {
      setEditorId(visibleEditors[0]?.id ?? "");
    }
  }, [editorId, visibleEditors]);

  return (
    <form className="border-y border-stone-200 bg-white py-5" onSubmit={assign}>
      <h3 className="text-base font-semibold text-stone-950">
        Assign Handling Editor
      </h3>
      <p className="mt-1 text-sm text-stone-600">
        Screening has passed. Choose an active Handling Editor in this journal's
        scope.
      </p>
      {error ? (
        <div className="mt-3">
          <ErrorNotice message={error} />
        </div>
      ) : null}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <label className="text-sm font-medium text-stone-700">
          Search eligible Handling Editors
          <input
            className="mt-1"
            type="search"
            placeholder="Name, email, institution, expertise"
            value={query}
            disabled={loadingEditors || busy}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="min-w-80 flex-1 text-sm font-medium text-stone-700">
          Eligible editor
          <select
            className="mt-1"
            required
            value={editorId}
            disabled={loadingEditors || busy || !visibleEditors.length}
            onChange={(event) => setEditorId(event.target.value)}
          >
            {visibleEditors.map((editor) => (
              <option key={editor.id} value={editor.id}>
                {editor.fullName} · {editor._count.editorAssignments} active
              </option>
            ))}
          </select>
        </label>
      </div>
      {!loadingEditors && !visibleEditors.length ? (
        <p className="mt-3 text-sm text-stone-600">
          No eligible Handling Editors match this search.
        </p>
      ) : null}
      <div className="mt-4">
        <Button disabled={busy || loadingEditors || !editorId}>
          <UserPlus size={16} /> {busy ? "Assigning" : "Assign"}
        </Button>
      </div>
    </form>
  );
}

function ActiveEditorAssignment({
  assignment,
}: {
  assignment: EditorAssignment;
}) {
  return (
    <section className="border-y border-stone-200 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-stone-950">
            Active Handling Editor
          </h3>
          <p className="mt-2 font-medium text-stone-900">
            {assignment.editor.fullName}
          </p>
          <p className="text-sm text-stone-600">
            {assignment.editor.email}
            {assignment.editor.institution
              ? ` - ${assignment.editor.institution}`
              : ""}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Assigned {new Date(assignment.assignedAt).toLocaleString()}
          </p>
        </div>
        <StatusBadge tone="green">Active</StatusBadge>
      </div>
    </section>
  );
}

function workflowActionMessage(status: string, screeningCount: number) {
  if (status === "RETURNED_FOR_TECHNICAL_CORRECTIONS") {
    return "The manuscript is with the Author for correction. Screening controls will return after resubmission.";
  }
  if (status === "DESK_REJECTED") {
    return "Screening is complete and the manuscript was desk rejected.";
  }
  if (screeningCount) {
    return "Screening is complete. No further screening action is available from the current workflow state.";
  }
  return "Screening actions are not available from the current workflow state.";
}

function HandlingEditorActions({
  manuscript,
  reload,
}: {
  manuscript: Manuscript;
  reload: () => Promise<void>;
}) {
  const { authFetch } = useAuth();
  const [rounds, setRounds] = useState<ReviewRound[]>([]);
  const [reviewers, setReviewers] = useState<ReviewerCandidate[]>([]);
  const [query, setQuery] = useState("");
  const [reviewerId, setReviewerId] = useState("");
  const [replacementReason, setReplacementReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reviewLoadingId, setReviewLoadingId] = useState<string | null>(null);
  const [selectedReview, setSelectedReview] =
    useState<EditorialReviewPayload | null>(null);

  const loadRounds = useCallback(async () => {
    if (manuscript.status === "EDITOR_ASSIGNED") return;
    try {
      setRounds(
        await parseResponse<ReviewRound[]>(
          await authFetch(`/review-rounds/manuscript/${manuscript.id}`),
        ),
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to load review round.",
      );
    }
  }, [authFetch, manuscript.id, manuscript.status]);

  useEffect(() => {
    void loadRounds();
  }, [loadRounds]);

  async function startRound() {
    setBusy(true);
    setError(null);
    try {
      await parseResponse(
        await authFetch(`/review-rounds/manuscript/${manuscript.id}/start`, {
          method: "POST",
          body: JSON.stringify({ requiredReviewCount: 2 }),
        }),
      );
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to start review round.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function searchReviewers(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const params = new URLSearchParams({
        manuscriptId: manuscript.id,
        ...(query ? { q: query } : {}),
      });
      const payload = await parseResponse<ReviewerCandidate[]>(
        await authFetch(`/reviewers?${params}`),
      );
      setReviewers(payload);
      setReviewerId(payload.find((item) => item.available)?.id ?? "");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Reviewer search failed.",
      );
    }
  }

  async function invite() {
    const round = rounds[0];
    if (!round || !reviewerId || !manuscript.currentVersion) return;
    setBusy(true);
    setError(null);
    try {
      await parseResponse(
        await authFetch("/reviewer-assignments/invite", {
          method: "POST",
          body: JSON.stringify({
            manuscriptId: manuscript.id,
            versionId: manuscript.currentVersion.id,
            reviewRoundId: round.id,
            reviewerId,
          }),
        }),
      );
      await loadRounds();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Invitation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function expire(assignmentId: string) {
    await mutateAssignment(`/reviewer-assignments/${assignmentId}/expire`, {});
  }

  async function replace(assignmentId: string) {
    if (!reviewerId || !replacementReason.trim()) {
      setError("Select a replacement Reviewer and enter a reason.");
      return;
    }
    await mutateAssignment(`/reviewer-assignments/${assignmentId}/replace`, {
      reviewerId,
      reason: replacementReason,
    });
  }

  async function openSubmittedReview(assignmentId: string) {
    setReviewLoadingId(assignmentId);
    setError(null);
    try {
      const payload = await parseResponse<EditorialReviewPayload>(
        await authFetch(`/review-reports/assignment/${assignmentId}`),
      );
      if (!payload.reviewReports.length) {
        throw new Error("No submitted review report is available.");
      }
      setSelectedReview(payload);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to load submitted review.",
      );
    } finally {
      setReviewLoadingId(null);
    }
  }

  async function mutateAssignment(path: string, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      await parseResponse(
        await authFetch(path, { method: "PATCH", body: JSON.stringify(body) }),
      );
      await loadRounds();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Assignment update failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (manuscript.status === "EDITOR_ASSIGNED") {
    return (
      <section className="border-y border-stone-200 bg-white py-5">
        <h3 className="text-base font-semibold text-stone-950">Peer review</h3>
        {error ? (
          <div className="mt-3">
            <ErrorNotice message={error} />
          </div>
        ) : null}
        <Button
          className="mt-4"
          disabled={busy}
          onClick={() => void startRound()}
        >
          <Play size={16} /> Start review round
        </Button>
      </section>
    );
  }

  const round = rounds[0];
  return (
    <section className="border-y border-stone-200 bg-white py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-stone-950">
            Reviewer management
          </h3>
          <p className="text-sm text-stone-600">
            {round
              ? `Round ${round.roundNumber} · ${round.requiredReviewCount} final reviews required`
              : "Loading round"}
          </p>
        </div>
        {round ? (
          <StatusBadge tone={statusTone(round.status)}>
            {formatStatus(round.status)}
          </StatusBadge>
        ) : null}
      </div>
      {error ? (
        <div className="mt-3">
          <ErrorNotice message={error} />
        </div>
      ) : null}
      <form className="mt-4 flex flex-wrap gap-2" onSubmit={searchReviewers}>
        <input
          className="min-w-72 flex-1"
          placeholder="Expertise, name, institution"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button variant="secondary">
          <Search size={16} /> Search
        </Button>
      </form>
      {reviewers.length ? (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="min-w-80 flex-1 text-sm font-medium text-stone-700">
            Reviewer
            <select
              className="mt-1"
              value={reviewerId}
              onChange={(event) => setReviewerId(event.target.value)}
            >
              {reviewers.map((reviewer) => (
                <option
                  key={reviewer.id}
                  value={reviewer.id}
                  disabled={!reviewer.available}
                >
                  {reviewer.name} · {reviewer.currentActiveReviews}/
                  {reviewer.maximumActiveReviews} active
                </option>
              ))}
            </select>
          </label>
          <Button disabled={busy || !reviewerId} onClick={() => void invite()}>
            <Send size={16} /> Invite
          </Button>
        </div>
      ) : null}
      {round?.assignments.length ? (
        <div className="mt-5">
          <DataTable>
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 text-xs uppercase text-stone-500">
                <tr>
                  <th className="px-4 py-3">Reviewer</th>
                  <th className="px-4 py-3">Response</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {round.assignments.map((assignment) => (
                  <tr key={assignment.id} className="border-t border-stone-100">
                    <td className="px-4 py-3">{assignment.reviewerName}</td>
                    <td className="px-4 py-3">
                      {formatStatus(assignment.invitationResponse)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge tone={statusTone(assignment.status)}>
                        {formatStatus(assignment.status)}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3">
                      {assignment.status === "COMPLETED" ? (
                        <Button
                          variant="secondary"
                          disabled={busy || reviewLoadingId === assignment.id}
                          onClick={() => void openSubmittedReview(assignment.id)}
                        >
                          <Eye size={15} />{" "}
                          {reviewLoadingId === assignment.id
                            ? "Loading..."
                            : "View review"}
                        </Button>
                      ) : assignment.status === "INVITATION_SENT" &&
                        assignment.invitationResponseDueAt &&
                        new Date(assignment.invitationResponseDueAt) <
                          new Date() ? (
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void expire(assignment.id)}
                        >
                          <RefreshCw size={15} /> Expire
                        </Button>
                      ) : ["DECLINED", "NO_RESPONSE"].includes(
                          assignment.status,
                        ) ? (
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void replace(assignment.id)}
                        >
                          <RefreshCw size={15} /> Replace
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTable>
          <label className="mt-3 block text-sm font-medium text-stone-700">
            Replacement reason
            <input
              className="mt-1"
              value={replacementReason}
              onChange={(event) => setReplacementReason(event.target.value)}
            />
          </label>
        </div>
      ) : null}

      {selectedReview ? (
        <SubmittedReviewPanel
          payload={selectedReview}
          onClose={() => setSelectedReview(null)}
        />
      ) : null}
    </section>
  );
}

function SubmittedReviewPanel({
  payload,
  onClose,
}: {
  payload: EditorialReviewPayload;
  onClose: () => void;
}) {
  const report = payload.reviewReports[0];
  if (!report) return null;

  const criteria = parseEditorialCriteria(report);
  const authorComments = splitEditorialAuthorComments(
    report.commentsToAuthors ?? "",
  );

  return (
    <section className="mt-6 rounded-md border border-stone-300 bg-stone-50 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Submitted reviewer report
          </p>
          <h4 className="mt-1 text-lg font-semibold text-stone-950">
            {payload.assignmentId}
          </h4>
          <p className="mt-1 text-sm text-stone-600">
            Round {payload.reviewRound?.roundNumber ?? 1}
            {report.submittedAt
              ? ` · Submitted ${new Date(report.submittedAt).toLocaleString()}`
              : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge tone={report.draft ? "yellow" : "green"}>
            {report.draft ? "Draft" : "Submitted"}
          </StatusBadge>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>

      <div className="mt-5">
        <h5 className="font-semibold text-stone-900">Evaluation criteria</h5>
        <div className="mt-3 overflow-x-auto border border-stone-200 bg-white">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-stone-50 text-xs uppercase text-stone-500">
              <tr>
                <th className="px-3 py-3">Criterion</th>
                <th className="px-3 py-3">Rating</th>
                <th className="px-3 py-3">Reviewer comment</th>
              </tr>
            </thead>
            <tbody>
              {criteria.map((item) => (
                <tr key={item.index} className="border-t border-stone-100 align-top">
                  <td className="px-3 py-3 font-medium text-stone-800">
                    {item.index + 1}. {editorialEvaluationCriteria[item.index]}
                  </td>
                  <td className="px-3 py-3">
                    {humanizeReviewRating(item.rating)}
                  </td>
                  <td className="px-3 py-3 whitespace-pre-wrap text-stone-700">
                    {item.comment || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ReviewReadOnlyBlock
        title="Overall Assessment"
        value={report.overallAssessment}
      />
      <ReviewReadOnlyBlock
        title="Major Comments"
        value={authorComments.major}
        audience="Author-visible"
      />
      <ReviewReadOnlyBlock
        title="Minor Comments"
        value={authorComments.minor}
        audience="Author-visible"
      />

      <section className="mt-5 rounded-md border border-amber-300 bg-amber-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h5 className="font-semibold text-amber-950">
            Confidential Comments to the Editor
          </h5>
          <StatusBadge tone="yellow">EDITOR ONLY</StatusBadge>
        </div>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-amber-950">
          {report.confidentialCommentsToEditor?.trim() ||
            "No confidential comments were submitted."}
        </p>
      </section>

      <section className="mt-5 rounded-md border border-stone-200 bg-white p-4">
        <h5 className="font-semibold text-stone-900">
          Editorial Recommendation
        </h5>
        <p className="mt-2 text-sm font-medium text-stone-900">
          {formatStatus(report.recommendationCode ?? report.recommendation)}
        </p>
        <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-stone-500">
          Rationale for Recommendation
        </p>
        <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-stone-700">
          {authorComments.rationale || "No rationale provided."}
        </p>
      </section>

      <p className="mt-4 text-xs text-stone-500">
        This report is read-only. Reviewer identity and confidential editorial
        comments must not be exposed to authors.
      </p>
    </section>
  );
}

function ReviewReadOnlyBlock({
  title,
  value,
  audience,
}: {
  title: string;
  value?: string | null;
  audience?: string;
}) {
  return (
    <section className="mt-5 rounded-md border border-stone-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h5 className="font-semibold text-stone-900">{title}</h5>
        {audience ? (
          <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            {audience}
          </span>
        ) : null}
      </div>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-stone-700">
        {value?.trim() || "No comments provided."}
      </p>
    </section>
  );
}

function Timeline({ manuscript }: { manuscript: Manuscript }) {
  return (
    <section>
      <h3 className="text-base font-semibold text-stone-950">
        Status timeline
      </h3>
      <ol className="mt-3 border-l border-stone-300 pl-5">
        {manuscript.statusHistory.map((entry) => (
          <li key={entry.id} className="relative pb-5 text-sm">
            <span className="absolute -left-[25px] top-1 size-2 rounded-full bg-moss" />
            <p className="font-medium text-stone-900">
              {formatStatus(entry.newStatus)}
            </p>
            <p className="text-stone-600">
              {entry.reason ?? "Workflow status updated"}
            </p>
            <time className="text-xs text-stone-500">
              {new Date(entry.changedAt).toLocaleString()}
            </time>
          </li>
        ))}
      </ol>
    </section>
  );
}

