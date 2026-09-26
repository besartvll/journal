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

type ProductionRecordView = {
  id: string;
  manuscriptId: string;
  status: string;
  acceptedSourceFileId: string | null;
  workingFileId: string | null;
  copyeditedFileId: string | null;
  typesetFileId: string | null;
  proofreadFileId: string | null;
  proofFileId: string | null;
  authorAnnotatedProofFileId: string | null;
  proofCorrectionsFileId: string | null;
  finalApprovedProofFileId: string | null;
  copyeditingStartedAt: string | null;
  copyeditingCompletedAt: string | null;
  typesettingStartedAt: string | null;
  typesettingCompletedAt: string | null;
  proofreadingStartedAt: string | null;
  proofreadingCompletedAt: string | null;
  proofsSentAt: string | null;
  authorProofStatus: string;
  authorProofRespondedAt: string | null;
  authorProofApprovedAt: string | null;
  authorCorrectionNotes: string | null;
  correctionsAt: string | null;
  readyForPublicationAt: string | null;
  publishedAt: string | null;
  doi: string | null;
  volumeId: string | null;
  issueId: string | null;
  pageRange: string | null;
  publicUrl: string | null;
};

type AuthorProofView = {
  productionRecordId: string;
  manuscriptId: string;
  proofFileId: string;
  authorAnnotatedProofFileId: string | null;
  authorAnnotatedProofFile: {
    id: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    category: string;
  } | null;
  proofsSentAt: string;
  authorProofStatus: string;
  authorProofRespondedAt: string | null;
  authorProofApprovedAt: string | null;
  authorCorrectionNotes: string | null;
  correctionsAt: string | null;
  readyForPublicationAt: string | null;
  publishedAt: string | null;
  canRespond: boolean;
  proof: {
    id: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
  };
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
  handlingEditorRecommendation?: string | null;
  handlingEditorRationale?: string | null;
  handlingEditorRecommendedAt?: string | null;
  sourceReviewRoundId?: string | null;
  proposedHandlingEditorId?: string | null;
  confirmedHandlingEditorId?: string | null;
  handlingEditorConfirmedById?: string | null;
  handlingEditorConfirmedAt?: string | null;
  assignments: Array<{
    id: string;
    assignmentId: string;
    reviewerId: string;
    sourceReviewerAssignmentId?: string | null;
    active: boolean;
    reviewerName: string;
    status: string;
    invitationResponse: string;
    invitationSentAt?: string | null;
    invitationResponseAt?: string | null;
    invitationResponseDueAt?: string | null;
    reviewDueAt: string | null;
    reviewSubmittedAt?: string | null;
    deadlineExtensionRequests: Array<{
      id: string;
      currentDueAt: string;
      requestedDueAt: string;
      reason: string;
      status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
      decisionNote: string | null;
      createdAt: string;
      decidedAt: string | null;
    }>;
  }>;
};

type ReviewerCandidate = {
  id: string;
  name: string;
  institution: string | null;
  department?: string | null;
  academicTitle?: string | null;
  country: string | null;
  expertise: string[];
  researchInterests?: string[];
  keywords?: string[];
  currentActiveReviews: number;
  maximumActiveReviews: number;
  available: boolean;
  conflictDetected: boolean;
  recommendation: {
    jelMatchScore: number;
    qualityScore: number;
    availabilityScore: number;
    reliabilityScore: number;
    overallScore: number | null;
    coverage: number;
    exactMatches: number;
    subcategoryMatches: number;
    mainCategoryMatches: number;
    jelMatches: Array<{
      manuscriptCode: string;
      manuscriptLabel: string;
      reviewerCode: string | null;
      reviewerLabel: string | null;
      matchType: "EXACT" | "SUBCATEGORY" | "MAIN_CATEGORY" | "NONE";
      expertiseLevel: "HIGH" | "MODERATE" | "WORKING_KNOWLEDGE" | null;
      verified: boolean;
      points: number;
      maximumPoints: number;
    }>;
  };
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
  const [productionRecord, setProductionRecord] =
    useState<ProductionRecordView | null>(null);
  const [authorProof, setAuthorProof] = useState<AuthorProofView | null>(null);
  const [assignments, setAssignments] = useState<EditorAssignment[]>([]);
  const [editorialReviewRounds, setEditorialReviewRounds] = useState<
    ReviewRound[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const isAuthorWorkspace =
    activeRole === ROLE_KEYS.registeredUser || activeRole === ROLE_KEYS.author;

  const isEditorialWorkspace =
    activeRole === ROLE_KEYS.managingEditor ||
    activeRole === ROLE_KEYS.editorInChief;
  const isProductionWorkspace = activeRole === ROLE_KEYS.productionEditor;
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
        const [
          loadedFiles,
          loadedScreenings,
          loadedAssignments,
          loadedReviewRounds,
          productionRecords,
        ] = await Promise.all([
          authFetch(`/files/manuscript/${manuscriptId}`).then(
            parseResponse<ManuscriptFile[]>,
          ),
          authFetch(`/editorial-screening/${manuscriptId}`).then(
            parseResponse<ScreeningRecord[]>,
          ),
          authFetch(`/editor-assignments/manuscript/${manuscriptId}`).then(
            parseResponse<EditorAssignment[]>,
          ),
          authFetch(`/review-rounds/manuscript/${manuscriptId}`).then(
            parseResponse<ReviewRound[]>,
          ),
          authFetch("/production").then(parseResponse<ProductionRecordView[]>),
        ]);
        setFiles(loadedFiles);
        setAuthorProof(null);
        setProductionRecord(
          productionRecords.find(
            (record) => record.manuscriptId === manuscriptId,
          ) ?? null,
        );
        setAuthorProof(null);
        setScreenings(loadedScreenings);
        setAssignments(loadedAssignments);
        setEditorialReviewRounds(loadedReviewRounds);
      } else if (isProductionWorkspace) {
        const [loadedFiles, productionRecords] = await Promise.all([
          authFetch(`/files/manuscript/${manuscriptId}`).then(
            parseResponse<ManuscriptFile[]>,
          ),
          authFetch("/production").then(parseResponse<ProductionRecordView[]>),
        ]);

        setFiles(loadedFiles);
        setAuthorProof(null);
        setProductionRecord(
          productionRecords.find(
            (record) => record.manuscriptId === manuscriptId,
          ) ?? null,
        );
        setScreenings([]);
        setAssignments([]);
        setEditorialReviewRounds([]);
      } else {
        setFiles([]);
        setProductionRecord(null);
        setScreenings([]);
        setAssignments([]);
        setEditorialReviewRounds([]);

        if (
          isAuthorWorkspace &&
          ["PROOFS_SENT", "READY_FOR_PUBLICATION", "PUBLISHED"].includes(
            loadedManuscript.status,
          )
        ) {
          const loadedAuthorProof = await parseResponse<AuthorProofView>(
            await authFetch(
              `/production/manuscript/${manuscriptId}/author-proof`,
            ),
          );

          setAuthorProof(loadedAuthorProof);
        } else {
          setAuthorProof(null);
        }
      }
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to load manuscript.",
      );
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    authFetch,
    isAuthorWorkspace,
    isEditorialWorkspace,
    isProductionWorkspace,
    manuscriptId,
  ]);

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
        PERMISSIONS.productionView,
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
              {isAuthorWorkspace
                ? "Back to My manuscripts"
                : "Back to Manuscript register"}
            </Link>
          </nav>
          <header className="border-b border-stone-200 pb-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-4xl">
                <p className="text-sm text-stone-500">
                  {manuscript.journal.name} | {manuscript.articleType.name}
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
                {isAuthorWorkspace &&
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

          {isProductionWorkspace ? (
            <ProductionWorkflowPanel
              manuscript={manuscript}
              production={productionRecord}
              files={files}
              reload={load}
              onSuccess={setSuccess}
            />
          ) : null}

          {(isEditorialWorkspace || isProductionWorkspace) &&
          productionRecord &&
          ["COPYEDITING", "PROOFREADING"].includes(productionRecord.status) ? (
            <PublicationPlacementPanel
              manuscript={manuscript}
              production={productionRecord}
              reload={load}
              onSuccess={setSuccess}
            />
          ) : null}
          {isEditorialWorkspace &&
          productionRecord &&
          ["READY", "PUBLISHED"].includes(productionRecord.status) ? (
            <FinalPublicationPanel
              manuscript={manuscript}
              production={productionRecord}
              files={files}
              reload={load}
              onSuccess={setSuccess}
            />
          ) : null}

          {isAuthorWorkspace && authorProof ? (
            <AuthorProofPanel
              manuscript={manuscript}
              proof={authorProof}
              reload={load}
              onSuccess={setSuccess}
            />
          ) : null}

          {isAuthorWorkspace ? (
            <AuthorRevisionPanel
              manuscript={manuscript}
              reload={load}
              onSuccess={setSuccess}
            />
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
                reviewRounds={editorialReviewRounds}
                canScreen={canScreen}
                canAssign={canAssign}
                reload={load}
                onSuccess={setSuccess}
              />
              <FinalEditorialDecisionPanel
                manuscript={manuscript}
                files={files}
                rounds={editorialReviewRounds}
                reload={load}
              />
              <ScreeningHistory screenings={screenings} />
            </>
          ) : null}

          {activeRole === ROLE_KEYS.handlingEditor ? (
            <HandlingEditorActions manuscript={manuscript} reload={load} />
          ) : null}

          {activeRole !== ROLE_KEYS.reviewer ? (
            <Timeline
              manuscript={manuscript}
              activeRole={activeRole}
              rounds={editorialReviewRounds}
            />
          ) : null}
        </div>
      ) : null}
    </AppShell>
  );
}

function PublicationPlacementPanel({
  manuscript,
  production,
  reload,
  onSuccess,
}: {
  manuscript: Manuscript;
  production: ProductionRecordView;
  reload: () => Promise<void>;
  onSuccess: (message: string | null) => void;
}) {
  const { authFetch, hasPermission } = useAuth();

  const canManagePublication = hasPermission(PERMISSIONS.publicationManage);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [publicationOptions, setPublicationOptions] = useState<{
    journal: {
      id: string;
      name: string;
      shortName: string;
      volumes: Array<{
        id: string;
        number: string;
        year: number;
        issues: Array<{
          id: string;
          number: string;
          title: string | null;
          publishedAt: string | null;
        }>;
      }>;
    };
  } | null>(null);

  const [placement, setPlacement] = useState({
    volumeId: production.volumeId ?? "",
    issueId: production.issueId ?? "",
  });

  useEffect(() => {
    setPlacement({
      volumeId: production.volumeId ?? "",
      issueId: production.issueId ?? "",
    });
  }, [production.volumeId, production.issueId]);

  useEffect(() => {
    if (!canManagePublication) return;

    let cancelled = false;

    authFetch(`/production/manuscript/${manuscript.id}/publication-options`)
      .then((response) =>
        parseResponse<{
          journal: {
            id: string;
            name: string;
            shortName: string;
            volumes: Array<{
              id: string;
              number: string;
              year: number;
              issues: Array<{
                id: string;
                number: string;
                title: string | null;
                publishedAt: string | null;
              }>;
            }>;
          };
        }>(response),
      )
      .then((payload) => {
        if (!cancelled) {
          setPublicationOptions(payload);
        }
      })
      .catch((reason) => {
        if (!cancelled) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load publication options.",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authFetch, canManagePublication, manuscript.id]);

  const selectedVolume =
    publicationOptions?.journal.volumes.find(
      (volume) => volume.id === placement.volumeId,
    ) ?? null;

  const selectedIssue =
    selectedVolume?.issues.find((issue) => issue.id === placement.issueId) ??
    null;

  async function savePlacement() {
    if (busy || !canManagePublication || production.doi) {
      return;
    }

    if (!placement.volumeId || !placement.issueId) {
      setError(
        "Select both a Volume and an Issue before saving the publication placement.",
      );
      return;
    }

    setBusy(true);
    setError(null);
    onSuccess(null);

    try {
      await parseResponse(
        await authFetch(
          `/production/manuscript/${manuscript.id}/publication-metadata`,
          {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              volumeId: placement.volumeId,
              issueId: placement.issueId,
            }),
          },
        ),
      );

      onSuccess("Publication placement saved successfully.");
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to save publication placement.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!canManagePublication) {
    return null;
  }

  return (
    <section className="rounded-lg border border-stone-200 bg-white p-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">
          Publication
        </p>

        <h3 className="mt-1 text-lg font-semibold text-stone-950">
          Publication Placement & DOI
        </h3>

        <p className="mt-1 max-w-3xl text-sm leading-6 text-stone-600">
          Assign the accepted article to a Volume and Issue before copyediting.
          When DOI allocation is enabled for the journal, the DOI is generated
          automatically and the publication placement is then locked.
        </p>
      </div>

      {error ? (
        <div className="mt-4">
          <ErrorNotice message={error} />
        </div>
      ) : null}

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <label className="text-sm font-medium text-stone-700">
          Volume
          <select
            value={placement.volumeId}
            disabled={busy || Boolean(production.doi)}
            onChange={(event) =>
              setPlacement((current) => ({
                ...current,
                volumeId: event.target.value,
                issueId: "",
              }))
            }
            className="mt-1 w-full border border-stone-300 bg-white px-3 py-2 text-sm disabled:bg-stone-100"
          >
            <option value="">Select volume</option>

            {publicationOptions?.journal.volumes.map((volume) => (
              <option key={volume.id} value={volume.id}>
                Volume {volume.number} ({volume.year})
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm font-medium text-stone-700">
          Issue
          <select
            value={placement.issueId}
            disabled={busy || Boolean(production.doi) || !selectedVolume}
            onChange={(event) =>
              setPlacement((current) => ({
                ...current,
                issueId: event.target.value,
              }))
            }
            className="mt-1 w-full border border-stone-300 bg-white px-3 py-2 text-sm disabled:bg-stone-100"
          >
            <option value="">Select issue</option>

            {selectedVolume?.issues.map((issue) => (
              <option key={issue.id} value={issue.id}>
                Issue {issue.number}
                {issue.title ? ` — ${issue.title}` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-4 rounded-md border border-stone-200 bg-stone-50 p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
          DOI
        </p>

        <p className="mt-1 font-mono text-sm text-stone-900">
          {production.doi ?? "Not allocated"}
        </p>

        {production.doi ? (
          <p className="mt-2 text-xs leading-5 text-stone-500">
            DOI, Volume and Issue are locked for this article.
          </p>
        ) : (
          <p className="mt-2 text-xs leading-5 text-stone-500">
            If DOI allocation is enabled, saving the Volume and Issue will
            allocate the DOI automatically.
          </p>
        )}
      </div>

      {selectedVolume || selectedIssue ? (
        <div className="mt-3 text-xs text-stone-500">
          {selectedVolume
            ? `Volume ${selectedVolume.number} (${selectedVolume.year})`
            : ""}
          {selectedIssue ? ` · Issue ${selectedIssue.number}` : ""}
        </div>
      ) : null}

      {!production.doi ? (
        <div className="mt-4">
          <Button
            type="button"
            variant="secondary"
            disabled={busy || !placement.volumeId || !placement.issueId}
            onClick={() => void savePlacement()}
          >
            {busy ? "Saving..." : "Save Placement & Allocate DOI"}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
function FinalPublicationPanel({
  manuscript,
  production,
  files,
  reload,
  onSuccess,
}: {
  manuscript: Manuscript;
  production: ProductionRecordView;
  files: ManuscriptFile[];
  reload: () => Promise<void>;
  onSuccess: (message: string | null) => void;
}) {
  const { authFetch, hasPermission } = useAuth();
  const [busy, setBusy] = useState(false);
  const [metadataBusy, setMetadataBusy] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [publicationOptions, setPublicationOptions] = useState<{
    journal: {
      id: string;
      name: string;
      shortName: string;
      volumes: Array<{
        id: string;
        number: string;
        year: number;
        issues: Array<{
          id: string;
          number: string;
          title: string | null;
          publishedAt: string | null;
        }>;
      }>;
    };
  } | null>(null);

  const [metadata, setMetadata] = useState({
    volumeId: production.volumeId ?? "",
    issueId: production.issueId ?? "",
    pageRange: production.pageRange ?? "",
    publicUrl: production.publicUrl ?? "",
  });

  useEffect(() => {
    setMetadata({
      volumeId: production.volumeId ?? "",
      issueId: production.issueId ?? "",
      pageRange: production.pageRange ?? "",
      publicUrl: production.publicUrl ?? "",
    });
  }, [
    production.volumeId,
    production.issueId,
    production.pageRange,
    production.publicUrl,
  ]);

  useEffect(() => {
    let cancelled = false;

    authFetch(`/production/manuscript/${manuscript.id}/publication-options`)
      .then((response) =>
        parseResponse<{
          journal: {
            id: string;
            name: string;
            shortName: string;
            volumes: Array<{
              id: string;
              number: string;
              year: number;
              issues: Array<{
                id: string;
                number: string;
                title: string | null;
                publishedAt: string | null;
              }>;
            }>;
          };
        }>(response),
      )
      .then((payload) => {
        if (!cancelled) {
          setPublicationOptions(payload);
        }
      })
      .catch((reason) => {
        if (!cancelled) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load publication options.",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authFetch, manuscript.id]);

  const finalProof = production.finalApprovedProofFileId
    ? (files.find((file) => file.id === production.finalApprovedProofFileId) ??
      null)
    : null;

  const selectedVolume =
    publicationOptions?.journal.volumes.find(
      (volume) => volume.id === metadata.volumeId,
    ) ?? null;

  const selectedIssue =
    selectedVolume?.issues.find((issue) => issue.id === metadata.issueId) ??
    null;

  async function openFinalProof() {
    if (!finalProof || busyFileId) return;

    setBusyFileId(finalProof.id);
    setError(null);

    try {
      const payload = await parseResponse<{ url: string }>(
        await authFetch(`/files/${finalProof.id}/signed-url`),
      );

      const link = document.createElement("a");
      link.href = payload.url;
      link.rel = "noopener noreferrer";
      link.target = "_blank";
      link.click();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to open the final approved proof.",
      );
    } finally {
      setBusyFileId(null);
    }
  }

  async function savePublicationMetadata() {
    if (metadataBusy || !hasPermission(PERMISSIONS.publicationManage)) {
      return;
    }

    setMetadataBusy(true);
    setError(null);
    onSuccess(null);

    try {
      await parseResponse(
        await authFetch(
          `/production/manuscript/${manuscript.id}/publication-metadata`,
          {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              volumeId: metadata.volumeId || undefined,
              issueId: metadata.issueId || undefined,
              pageRange: metadata.pageRange.trim(),
              publicUrl: metadata.publicUrl.trim() || undefined,
            }),
          },
        ),
      );

      onSuccess("Publication metadata saved successfully.");
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to save publication metadata.",
      );
    } finally {
      setMetadataBusy(false);
    }
  }

  async function publishManuscript() {
    if (
      busy ||
      production.status !== "READY" ||
      !hasPermission(PERMISSIONS.publicationManage)
    ) {
      return;
    }

    setBusy(true);
    setError(null);
    onSuccess(null);

    try {
      await parseResponse(
        await authFetch(`/production/manuscript/${manuscript.id}/publish`, {
          method: "POST",
        }),
      );

      onSuccess("The manuscript has been published successfully.");
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to publish the manuscript.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
            Publication
          </p>

          <h2 className="mt-1 text-lg font-semibold text-stone-950">
            Final Approval & Publication
          </h2>

          <p className="mt-1 text-sm text-stone-600">
            Review the final proof and complete the publication metadata.
          </p>
        </div>

        <StatusBadge
          tone={production.status === "PUBLISHED" ? "green" : "blue"}
        >
          {production.status === "PUBLISHED"
            ? "Published"
            : "Ready for Publication"}
        </StatusBadge>
      </div>

      {error ? (
        <div className="mt-4 border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <div className="border border-stone-200 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
            Final approved proof
          </p>

          {finalProof ? (
            <>
              <p className="mt-2 text-sm font-medium text-stone-950">
                {finalProof.originalFilename}
              </p>

              <p className="mt-1 text-xs text-stone-500">
                {(finalProof.sizeBytes / 1024 / 1024).toFixed(2)} MB
              </p>

              <div className="mt-3">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={Boolean(busyFileId)}
                  onClick={() => void openFinalProof()}
                >
                  <FileText size={16} aria-hidden="true" />
                  {busyFileId ? "Opening..." : "Open Final Proof"}
                </Button>
              </div>
            </>
          ) : (
            <p className="mt-2 text-sm text-red-700">
              No final approved proof is linked to this publication record.
            </p>
          )}
        </div>

        <div className="border border-stone-200 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
            Publication status
          </p>

          {production.readyForPublicationAt ? (
            <p className="mt-2 text-sm text-stone-700">
              Ready for publication:{" "}
              {new Date(production.readyForPublicationAt).toLocaleString()}
            </p>
          ) : null}

          {production.publishedAt ? (
            <p className="mt-2 text-sm font-medium text-emerald-800">
              Published: {new Date(production.publishedAt).toLocaleString()}
            </p>
          ) : null}

          {production.doi ? (
            <p className="mt-2 text-sm text-stone-700">
              DOI:{" "}
              <a
                href={`https://doi.org/${production.doi}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-blue-700 underline"
              >
                {production.doi}
              </a>
            </p>
          ) : null}

          {production.publicUrl ? (
            <p className="mt-2 text-sm text-stone-700">
              Published article:{" "}
              <a
                href={production.publicUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-blue-700 underline"
              >
                View Published Article
              </a>
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-5 border border-stone-200 p-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
            Publication metadata
          </p>

          <p className="mt-1 text-sm text-stone-600">
            Assign the bibliographic information and public article link.
          </p>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="text-sm font-medium text-stone-700">
            DOI
            <div className="mt-1 min-h-10 border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-sm font-normal text-stone-900">
              {production.doi ?? "Not allocated"}
            </div>
          </div>
          <label className="text-sm font-medium text-stone-700">
            Volume
            <select
              value={metadata.volumeId}
              disabled={Boolean(production.doi)}
              onChange={(event) =>
                setMetadata((current) => ({
                  ...current,
                  volumeId: event.target.value,
                  issueId: "",
                }))
              }
              className="mt-1 w-full border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select volume</option>
              {publicationOptions?.journal.volumes.map((volume) => (
                <option key={volume.id} value={volume.id}>
                  Volume {volume.number} ({volume.year})
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium text-stone-700">
            Issue
            <select
              value={metadata.issueId}
              disabled={Boolean(production.doi) || !selectedVolume}
              onChange={(event) =>
                setMetadata((current) => ({
                  ...current,
                  issueId: event.target.value,
                }))
              }
              className="mt-1 w-full border border-stone-300 bg-white px-3 py-2 text-sm disabled:bg-stone-100"
            >
              <option value="">Select issue</option>
              {selectedVolume?.issues.map((issue) => (
                <option key={issue.id} value={issue.id}>
                  Issue {issue.number}
                  {issue.title ? ` — ${issue.title}` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium text-stone-700">
            Pages / Article number
            <input
              type="text"
              value={metadata.pageRange}
              onChange={(event) =>
                setMetadata((current) => ({
                  ...current,
                  pageRange: event.target.value,
                }))
              }
              placeholder="e.g. 15–29 or e1024"
              className="mt-1 w-full border border-stone-300 px-3 py-2 text-sm"
            />
          </label>

          <label className="text-sm font-medium text-stone-700 md:col-span-2">
            Public article URL
            <input
              type="url"
              value={metadata.publicUrl}
              onChange={(event) =>
                setMetadata((current) => ({
                  ...current,
                  publicUrl: event.target.value,
                }))
              }
              placeholder="https://..."
              className="mt-1 w-full border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
        </div>

        {selectedVolume || selectedIssue ? (
          <div className="mt-3 text-xs text-stone-500">
            {selectedVolume
              ? `Volume ${selectedVolume.number} (${selectedVolume.year})`
              : ""}
            {selectedIssue ? ` · Issue ${selectedIssue.number}` : ""}
          </div>
        ) : null}

        {hasPermission(PERMISSIONS.publicationManage) ? (
          <div className="mt-4">
            <Button
              type="button"
              variant="secondary"
              disabled={metadataBusy}
              onClick={() => void savePublicationMetadata()}
            >
              {metadataBusy ? "Saving..." : "Save Publication Metadata"}
            </Button>
          </div>
        ) : null}
      </div>

      {production.status === "READY" &&
      hasPermission(PERMISSIONS.publicationManage) ? (
        <div className="mt-5 border-t border-stone-200 pt-4">
          <Button
            type="button"
            disabled={busy || !finalProof}
            onClick={() => void publishManuscript()}
          >
            <Send size={16} aria-hidden="true" />
            {busy ? "Publishing..." : "Publish Manuscript"}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
function ProductionWorkflowPanel({
  manuscript,
  production,
  files,
  reload,
  onSuccess,
}: {
  manuscript: Manuscript;
  production: ProductionRecordView | null;
  files: ManuscriptFile[];
  reload: () => Promise<void>;
  onSuccess: (message: string | null) => void;
}) {
  const { authFetch, hasPermission } = useAuth();
  const [busy, setBusy] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [copyeditedUploadBusy, setCopyeditedUploadBusy] = useState(false);
  const [typesetUploadBusy, setTypesetUploadBusy] = useState(false);
  const [proofreadUploadBusy, setProofreadUploadBusy] = useState(false);
  const [proofUploadBusy, setProofUploadBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canManage = hasPermission(PERMISSIONS.productionManage);

  const workingFile = production?.workingFileId
    ? (files.find((file) => file.id === production.workingFileId) ?? null)
    : null;

  const copyeditedFile = production?.copyeditedFileId
    ? (files.find((file) => file.id === production.copyeditedFileId) ?? null)
    : null;

  const typesetFile = production?.typesetFileId
    ? (files.find((file) => file.id === production.typesetFileId) ?? null)
    : null;
  const proofreadFile = production?.proofreadFileId
    ? (files.find((file) => file.id === production.proofreadFileId) ?? null)
    : null;
  const proofFile = production?.proofFileId
    ? (files.find((file) => file.id === production.proofFileId) ?? null)
    : null;

  const authorAnnotatedProofFile = production?.authorAnnotatedProofFileId
    ? (files.find(
        (file) => file.id === production.authorAnnotatedProofFileId,
      ) ?? null)
    : null;

  const stages = [
    {
      label: "Accepted Manuscript",
      complete: Boolean(production?.acceptedSourceFileId),
    },
    {
      label: "Prepare for Copyediting",
      complete: Boolean(production?.workingFileId),
    },
    {
      label: "Copyediting",
      complete: Boolean(production?.copyeditingCompletedAt),
    },
    {
      label: "Typesetting",
      complete: Boolean(production?.typesettingCompletedAt),
    },
    {
      label: "Proofreading",
      complete: Boolean(production?.proofreadingCompletedAt),
    },
    {
      label: "Proof",
      complete: Boolean(production?.proofFileId),
    },
    {
      label: "Author Review",
      complete: production?.authorProofStatus === "APPROVED",
    },
    {
      label: "Final Approval",
      complete: Boolean(production?.finalApprovedProofFileId),
    },
    {
      label: "Publication",
      complete: production?.status === "PUBLISHED",
    },
  ];

  let currentStage = stages.findIndex((stage) => !stage.complete);

  if (currentStage < 0) {
    currentStage = stages.length - 1;
  }

  async function startProduction() {
    if (production || busy) return;

    setBusy(true);
    setError(null);
    onSuccess(null);

    try {
      await parseResponse(
        await authFetch(`/production/manuscript/${manuscript.id}/start`, {
          method: "POST",
        }),
      );

      onSuccess("Production has been started for this manuscript.");

      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to start production.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function prepareForCopyediting() {
    if (!production || busy) return;

    setBusy(true);
    setError(null);
    onSuccess(null);

    try {
      const result = await parseResponse<{
        generated: boolean;
        file: ManuscriptFile;
      }>(
        await authFetch(
          `/production/manuscript/${manuscript.id}/generate-working-document`,
          { method: "POST" },
        ),
      );

      onSuccess(
        result.generated
          ? "The manuscript has been prepared for copyediting."
          : "The manuscript is already prepared for copyediting.",
      );

      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to prepare the manuscript for copyediting.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function productionFileChecksum(file: File) {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      await file.arrayBuffer(),
    );

    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  }

  function copyeditingMimeType(file: File) {
    const name = file.name.toLowerCase();

    if (name.endsWith(".docx")) {
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    }

    if (name.endsWith(".doc")) {
      return "application/msword";
    }

    return null;
  }

  async function uploadCopyeditedManuscript(file: File) {
    if (!production || copyeditedUploadBusy) return;

    setCopyeditedUploadBusy(true);
    setError(null);
    onSuccess(null);

    try {
      const mimeType = copyeditingMimeType(file);

      if (!mimeType) {
        throw new Error("Please upload a DOC or DOCX file.");
      }

      const checksum = await productionFileChecksum(file);

      const initiated = await parseResponse<{
        file: ManuscriptFile;
        uploadUrl: string;
        headers: Record<string, string>;
        productionRecordId: string;
      }>(
        await authFetch(
          `/files/production/manuscript/${manuscript.id}/initiate-copyedited-upload`,
          {
            method: "POST",
            body: JSON.stringify({
              filename: file.name,
              mimeType,
              sizeBytes: file.size,
              checksum,
            }),
          },
        ),
      );

      const uploaded = await fetch(initiated.uploadUrl, {
        method: "PUT",
        headers: initiated.headers,
        body: file,
      });

      if (!uploaded.ok) {
        throw new Error(`Upload failed for ${file.name}.`);
      }

      await parseResponse<ManuscriptFile>(
        await authFetch(
          `/files/production/${initiated.file.id}/finalize-copyedited-upload`,
          {
            method: "POST",
            body: JSON.stringify({ checksum }),
          },
        ),
      );

      onSuccess(
        "Copyediting has been completed and the copyedited manuscript was uploaded successfully.",
      );

      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to upload the copyedited manuscript.",
      );
    } finally {
      setCopyeditedUploadBusy(false);
    }
  }

  async function uploadTypesetManuscript(file: File) {
    if (!production || typesetUploadBusy) return;

    setTypesetUploadBusy(true);
    setError(null);
    onSuccess(null);

    try {
      const mimeType = copyeditingMimeType(file);

      if (!mimeType) {
        throw new Error("Please upload a DOC or DOCX file.");
      }

      const checksum = await productionFileChecksum(file);

      const initiated = await parseResponse<{
        file: ManuscriptFile;
        uploadUrl: string;
        headers: Record<string, string>;
        productionRecordId: string;
      }>(
        await authFetch(
          `/files/production/manuscript/${manuscript.id}/initiate-typeset-upload`,
          {
            method: "POST",
            body: JSON.stringify({
              filename: file.name,
              mimeType,
              sizeBytes: file.size,
              checksum,
            }),
          },
        ),
      );

      const uploaded = await fetch(initiated.uploadUrl, {
        method: "PUT",
        headers: initiated.headers,
        body: file,
      });

      if (!uploaded.ok) {
        throw new Error(`Upload failed for ${file.name}.`);
      }

      await parseResponse<ManuscriptFile>(
        await authFetch(
          `/files/production/${initiated.file.id}/finalize-typeset-upload`,
          {
            method: "POST",
            body: JSON.stringify({ checksum }),
          },
        ),
      );

      onSuccess(
        "Typesetting has been completed and the typeset manuscript was uploaded successfully.",
      );

      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to upload the typeset manuscript.",
      );
    } finally {
      setTypesetUploadBusy(false);
    }
  }

  async function uploadProofreadManuscript(file: File) {
    if (!production || proofreadUploadBusy) return;

    setProofreadUploadBusy(true);
    setError(null);
    onSuccess(null);

    try {
      const lowerName = file.name.toLowerCase();

      const isSupported =
        file.type === "application/msword" ||
        file.type ===
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
        lowerName.endsWith(".doc") ||
        lowerName.endsWith(".docx");

      if (!isSupported) {
        throw new Error(
          "Please upload the proofreading manuscript as a DOC or DOCX file.",
        );
      }

      const buffer = await file.arrayBuffer();
      const digest = await crypto.subtle.digest("SHA-256", buffer);

      const checksum = Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");

      const initiated = await parseResponse<{
        file: {
          id: string;
        };
        uploadUrl: string;
        headers: Record<string, string>;
      }>(
        await authFetch(
          `/files/production/manuscript/${manuscript.id}/initiate-proofread-upload`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              filename: file.name,
              mimeType:
                file.type ||
                (lowerName.endsWith(".docx")
                  ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  : "application/msword"),
              sizeBytes: file.size,
              checksum,
            }),
          },
        ),
      );

      const uploadResponse = await fetch(initiated.uploadUrl, {
        method: "PUT",
        headers: initiated.headers,
        body: file,
      });

      if (!uploadResponse.ok) {
        throw new Error(
          "Unable to upload the proofreading manuscript to storage.",
        );
      }

      await parseResponse(
        await authFetch(
          `/files/production/${initiated.file.id}/finalize-proofread-upload`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ checksum }),
          },
        ),
      );

      onSuccess(
        "Proofreading has been completed and the proofread manuscript was uploaded successfully.",
      );

      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to upload the proofreading manuscript.",
      );
    } finally {
      setProofreadUploadBusy(false);
    }
  }
  async function uploadProductionProof(file: File) {
    if (!production || proofUploadBusy) return;

    setProofUploadBusy(true);
    setError(null);
    onSuccess(null);

    try {
      if (
        file.type !== "application/pdf" &&
        !file.name.toLowerCase().endsWith(".pdf")
      ) {
        throw new Error("Please upload a PDF proof file.");
      }

      const checksum = await productionFileChecksum(file);

      const initiated = await parseResponse<{
        file: ManuscriptFile;
        uploadUrl: string;
        headers: Record<string, string>;
        productionRecordId: string;
      }>(
        await authFetch(
          `/files/production/manuscript/${manuscript.id}/initiate-proof-upload`,
          {
            method: "POST",
            body: JSON.stringify({
              filename: file.name,
              mimeType: "application/pdf",
              sizeBytes: file.size,
              checksum,
            }),
          },
        ),
      );

      const uploaded = await fetch(initiated.uploadUrl, {
        method: "PUT",
        headers: initiated.headers,
        body: file,
      });

      if (!uploaded.ok) {
        throw new Error(`Upload failed for ${file.name}.`);
      }

      await parseResponse<ManuscriptFile>(
        await authFetch(
          `/files/production/${initiated.file.id}/finalize-proof-upload`,
          {
            method: "POST",
            body: JSON.stringify({ checksum }),
          },
        ),
      );

      onSuccess(
        production.status === "CORRECTIONS_RECEIVED"
          ? "The corrected proof was uploaded successfully."
          : "The production proof was uploaded successfully.",
      );

      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to upload the production proof.",
      );
    } finally {
      setProofUploadBusy(false);
    }
  }

  async function sendProofToAuthor() {
    if (!production || busy) return;

    setBusy(true);
    setError(null);
    onSuccess(null);

    try {
      await parseResponse(
        await authFetch(`/production/manuscript/${manuscript.id}/send-proofs`, {
          method: "POST",
        }),
      );

      onSuccess(
        production.proofCorrectionsFileId
          ? "The corrected proof has been sent to the author for review."
          : "The proof has been sent to the author for review.",
      );

      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to send the proof to the author.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function markReadyForPublication() {
    if (!production || busy) return;

    setBusy(true);
    setError(null);
    onSuccess(null);

    try {
      await parseResponse(
        await authFetch(
          `/production/manuscript/${manuscript.id}/mark-ready-for-publication`,
          {
            method: "POST",
          },
        ),
      );

      onSuccess("The manuscript has been marked ready for publication.");

      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to mark the manuscript ready for publication.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function publishManuscript() {
    if (!production || busy) return;

    setBusy(true);
    setError(null);
    onSuccess(null);

    try {
      await parseResponse(
        await authFetch(`/production/manuscript/${manuscript.id}/publish`, {
          method: "POST",
        }),
      );

      onSuccess("The manuscript has been published successfully.");

      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to publish the manuscript.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function openFile(file: ManuscriptFile) {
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
        reason instanceof Error
          ? reason.message
          : "Unable to open the production file.",
      );
    } finally {
      setBusyFileId(null);
    }
  }

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">
            Production
          </p>
          <h3 className="mt-1 text-lg font-semibold text-stone-950">
            Production Workflow
          </h3>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-stone-600">
            Manage the accepted manuscript through copyediting, typesetting,
            proof review, final approval, and publication.
          </p>
        </div>

        {production ? (
          <span className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-semibold text-stone-700">
            {formatStatus(production.status)}
          </span>
        ) : null}
      </div>

      {error ? (
        <div className="mt-4">
          <ErrorNotice message={error} />
        </div>
      ) : null}

      {!production ? (
        <div className="mt-5 rounded-lg border border-stone-200 bg-stone-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-stone-950">
                Ready to start production
              </p>

              <p className="mt-1 max-w-2xl text-sm leading-6 text-stone-600">
                This manuscript has been accepted and is ready to enter the
                production workflow. Starting production will create the
                production record and enable copyediting, typesetting, proof
                review, and publication steps.
              </p>
            </div>

            {canManage && manuscript.status === "ACCEPTED" ? (
              <Button
                type="button"
                disabled={busy}
                onClick={() => void startProduction()}
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                {busy ? "Starting..." : "Start Production"}
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <ol className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {stages.map((stage, index) => {
              const active = index === currentStage && !stage.complete;

              return (
                <li
                  key={stage.label}
                  className={`rounded-lg border p-3 ${
                    stage.complete
                      ? "border-emerald-200 bg-emerald-50"
                      : active
                        ? "border-stone-900 bg-stone-50"
                        : "border-stone-200 bg-white"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {stage.complete ? (
                      <CheckCircle2
                        size={16}
                        className="shrink-0 text-emerald-700"
                        aria-hidden="true"
                      />
                    ) : (
                      <span
                        className={`size-4 shrink-0 rounded-full border ${
                          active
                            ? "border-stone-900 bg-stone-900"
                            : "border-stone-300 bg-white"
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    <span className="text-sm font-medium text-stone-900">
                      {stage.label}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="mt-6 rounded-lg border border-stone-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <FileText
                  size={20}
                  className="mt-0.5 shrink-0 text-stone-700"
                  aria-hidden="true"
                />
                <div>
                  <h4 className="text-sm font-semibold text-stone-950">
                    Copyediting manuscript
                  </h4>

                  {workingFile ? (
                    <p className="mt-1 text-sm text-stone-600">
                      {workingFile.originalFilename}
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-stone-600">
                      Prepare the accepted manuscript before copyediting begins.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {production.workingFileId &&
                !production.copyeditedFileId &&
                !production.copyeditingCompletedAt &&
                canManage ? (
                  <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 hover:bg-stone-50">
                    <FileText size={15} aria-hidden="true" />
                    {copyeditedUploadBusy
                      ? "Uploading..."
                      : "Upload Copyedited Manuscript"}
                    <input
                      type="file"
                      accept=".doc,.docx"
                      className="sr-only"
                      disabled={copyeditedUploadBusy}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.currentTarget.value = "";

                        if (file) {
                          void uploadCopyeditedManuscript(file);
                        }
                      }}
                    />
                  </label>
                ) : null}

                {copyeditedFile ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busyFileId === copyeditedFile.id}
                    onClick={() => void openFile(copyeditedFile)}
                  >
                    <Download size={15} aria-hidden="true" />
                    {busyFileId === copyeditedFile.id
                      ? "Opening"
                      : "Open copyedited manuscript"}
                  </Button>
                ) : null}

                {workingFile ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busyFileId === workingFile.id}
                    onClick={() => void openFile(workingFile)}
                  >
                    <Download size={15} aria-hidden="true" />
                    {busyFileId === workingFile.id
                      ? "Opening"
                      : "Open manuscript"}
                  </Button>
                ) : null}

                {!production.workingFileId &&
                !production.copyeditedFileId &&
                !production.copyeditingCompletedAt &&
                canManage ? (
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => void prepareForCopyediting()}
                  >
                    <Play size={16} aria-hidden="true" />
                    {busy ? "Preparing..." : "Prepare for Copyediting"}
                  </Button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-stone-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <FileText
                  size={20}
                  className="mt-0.5 shrink-0 text-stone-700"
                  aria-hidden="true"
                />
                <div>
                  <h4 className="text-sm font-semibold text-stone-950">
                    Typesetting
                  </h4>

                  {typesetFile ? (
                    <>
                      <p className="mt-1 text-sm text-stone-600">
                        Typeset Manuscript
                      </p>
                      <p className="mt-1 text-sm font-medium text-stone-900">
                        {typesetFile.originalFilename}
                      </p>
                    </>
                  ) : copyeditedFile ? (
                    <>
                      <p className="mt-1 text-sm text-stone-600">
                        Source: Copyedited Manuscript
                      </p>
                      <p className="mt-1 text-sm font-medium text-stone-900">
                        {copyeditedFile.originalFilename}
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-sm text-stone-600">
                      A finalized copyedited manuscript is required before
                      typesetting can begin.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {production.status === "TYPESETTING" &&
                production.copyeditedFileId &&
                !production.typesetFileId &&
                !production.typesettingCompletedAt &&
                canManage ? (
                  <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 hover:bg-stone-50">
                    <FileText size={15} aria-hidden="true" />
                    {typesetUploadBusy
                      ? "Uploading..."
                      : "Upload Typeset Manuscript"}
                    <input
                      type="file"
                      accept=".doc,.docx"
                      className="sr-only"
                      disabled={typesetUploadBusy}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.currentTarget.value = "";

                        if (file) {
                          void uploadTypesetManuscript(file);
                        }
                      }}
                    />
                  </label>
                ) : null}

                {typesetFile ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busyFileId === typesetFile.id}
                    onClick={() => void openFile(typesetFile)}
                  >
                    <Download size={15} aria-hidden="true" />
                    {busyFileId === typesetFile.id
                      ? "Opening"
                      : "Open typeset manuscript"}
                  </Button>
                ) : null}

                {copyeditedFile ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busyFileId === copyeditedFile.id}
                    onClick={() => void openFile(copyeditedFile)}
                  >
                    <Download size={15} aria-hidden="true" />
                    {busyFileId === copyeditedFile.id
                      ? "Opening"
                      : "Open copyedited source"}
                  </Button>
                ) : null}
              </div>
            </div>
            <div className="mt-4 rounded-lg border border-stone-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <FileText
                    size={20}
                    className="mt-0.5 shrink-0 text-stone-700"
                    aria-hidden="true"
                  />
                  <div>
                    <h4 className="text-sm font-semibold text-stone-950">
                      Proofreading
                    </h4>

                    {proofreadFile ? (
                      <>
                        <p className="mt-1 text-sm text-stone-600">
                          Proofread Manuscript
                        </p>
                        <p className="mt-1 text-sm font-medium text-stone-900">
                          {proofreadFile.originalFilename}
                        </p>
                      </>
                    ) : production.status === "PROOFREADING" ? (
                      <p className="mt-1 text-sm text-stone-600">
                        Review and correct the typeset manuscript for language
                        and editorial errors, then upload the proofread DOC or
                        DOCX file.
                      </p>
                    ) : (
                      <p className="mt-1 text-sm text-stone-600">
                        A finalized typeset manuscript is required before
                        proofreading can begin.
                      </p>
                    )}

                    {production.proofreadingCompletedAt ? (
                      <p className="mt-1 text-xs text-stone-500">
                        Completed{" "}
                        {new Date(
                          production.proofreadingCompletedAt,
                        ).toLocaleString()}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {production.status === "PROOFREADING" &&
                  production.typesetFileId &&
                  !production.proofreadFileId &&
                  !production.proofreadingCompletedAt &&
                  canManage ? (
                    <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 hover:bg-stone-50">
                      <FileText size={15} aria-hidden="true" />
                      {proofreadUploadBusy
                        ? "Uploading..."
                        : "Upload Proofread Manuscript"}

                      <input
                        type="file"
                        accept=".doc,.docx"
                        className="sr-only"
                        disabled={proofreadUploadBusy}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.currentTarget.value = "";

                          if (file) {
                            void uploadProofreadManuscript(file);
                          }
                        }}
                      />
                    </label>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="mt-4 rounded-lg border border-stone-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <FileText
                    size={20}
                    className="mt-0.5 shrink-0 text-stone-700"
                    aria-hidden="true"
                  />
                  <div>
                    <h4 className="text-sm font-semibold text-stone-950">
                      Proof & Author Review
                    </h4>

                    {proofFile ? (
                      <>
                        <p className="mt-1 text-sm font-medium text-stone-900">
                          {proofFile.originalFilename}
                        </p>
                        <p className="mt-1 text-xs text-stone-500">
                          Author status:{" "}
                          {formatStatus(production.authorProofStatus)}
                        </p>
                      </>
                    ) : production.status === "CORRECTIONS_RECEIVED" ? (
                      <p className="mt-1 text-sm text-stone-600">
                        The author requested corrections. Prepare and upload a
                        corrected PDF proof.
                      </p>
                    ) : (
                      <p className="mt-1 text-sm text-stone-600">
                        Prepare and upload the final PDF proof from the
                        proofread manuscript before sending it to the author.
                      </p>
                    )}

                    {production.proofsSentAt ? (
                      <p className="mt-1 text-xs text-stone-500">
                        Last sent{" "}
                        {new Date(production.proofsSentAt).toLocaleString()}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {((production.status === "PROOFREADING" &&
                    production.proofreadFileId &&
                    production.proofreadingCompletedAt) ||
                    production.status === "CORRECTIONS_RECEIVED") &&
                  production.typesetFileId &&
                  canManage ? (
                    <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 hover:bg-stone-50">
                      <FileText size={15} aria-hidden="true" />
                      {proofUploadBusy
                        ? "Uploading..."
                        : production.status === "CORRECTIONS_RECEIVED"
                          ? "Upload Corrected Proof"
                          : "Upload Proof PDF"}

                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        className="sr-only"
                        disabled={proofUploadBusy}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.currentTarget.value = "";

                          if (file) {
                            void uploadProductionProof(file);
                          }
                        }}
                      />
                    </label>
                  ) : null}

                  {proofFile ? (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busyFileId === proofFile.id}
                      onClick={() => void openFile(proofFile)}
                    >
                      <Download size={15} aria-hidden="true" />
                      {busyFileId === proofFile.id ? "Opening" : "Open Proof"}
                    </Button>
                  ) : null}

                  {production.status === "PROOFS" &&
                  production.proofFileId &&
                  production.authorProofStatus === "NOT_SENT" &&
                  canManage ? (
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => void sendProofToAuthor()}
                    >
                      <Send size={16} aria-hidden="true" />
                      {busy
                        ? "Sending..."
                        : production.proofCorrectionsFileId
                          ? "Send Corrected Proof"
                          : "Send Proof to Author"}
                    </Button>
                  ) : null}
                </div>
              </div>

              {production.authorProofStatus === "AWAITING_AUTHOR" ? (
                <div className="mt-4 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                  Waiting for the submitting author to approve the proof or
                  request corrections.
                </div>
              ) : null}

              {production.authorProofStatus === "CORRECTIONS_REQUESTED" ? (
                <div className="mt-4 rounded-md border border-yellow-200 bg-yellow-50 p-4 text-yellow-950">
                  <p className="text-sm font-semibold">
                    The author requested proof corrections.
                  </p>

                  {production.authorCorrectionNotes ? (
                    <div className="mt-3">
                      <p className="text-xs font-semibold uppercase tracking-wide">
                        Correction notes
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm leading-6">
                        {production.authorCorrectionNotes}
                      </p>
                    </div>
                  ) : null}

                  {authorAnnotatedProofFile ? (
                    <div className="mt-3 rounded-md border border-yellow-200 bg-white p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide">
                        Annotated proof
                      </p>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2">
                          <FileText
                            size={17}
                            className="shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate text-sm font-medium">
                            {authorAnnotatedProofFile.originalFilename}
                          </span>
                        </div>

                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busyFileId === authorAnnotatedProofFile.id}
                          onClick={() =>
                            void openFile(authorAnnotatedProofFile)
                          }
                        >
                          <Download size={15} aria-hidden="true" />
                          {busyFileId === authorAnnotatedProofFile.id
                            ? "Opening..."
                            : "Open Annotated Proof"}
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  <p className="mt-3 text-sm">
                    Prepare and upload a corrected PDF proof, then send it to
                    the author for another review.
                  </p>
                </div>
              ) : null}

              {production.authorProofStatus === "APPROVED" ? (
                <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                  The author approved the current proof.
                </div>
              ) : null}
            </div>

            <div className="mt-4 rounded-lg border border-stone-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h4 className="text-sm font-semibold text-stone-950">
                    Final Approval & Publication
                  </h4>

                  <p className="mt-1 text-sm text-stone-600">
                    Confirm the author-approved proof as final before
                    publication.
                  </p>

                  {production.readyForPublicationAt ? (
                    <p className="mt-1 text-xs text-stone-500">
                      Ready for publication{" "}
                      {new Date(
                        production.readyForPublicationAt,
                      ).toLocaleString()}
                    </p>
                  ) : null}

                  {production.publishedAt ? (
                    <p className="mt-1 text-xs font-medium text-emerald-800">
                      Published{" "}
                      {new Date(production.publishedAt).toLocaleString()}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2">
                  {production.status === "PROOFS" &&
                  production.authorProofStatus === "APPROVED" &&
                  canManage ? (
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => void markReadyForPublication()}
                    >
                      <CheckCircle2 size={16} aria-hidden="true" />
                      {busy ? "Processing..." : "Mark Ready for Publication"}
                    </Button>
                  ) : null}

                  {production.status === "READY" &&
                  hasPermission(PERMISSIONS.publicationManage) ? (
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => void publishManuscript()}
                    >
                      <Send size={16} aria-hidden="true" />
                      {busy ? "Publishing..." : "Publish Manuscript"}
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
function AuthorProofPanel({
  manuscript,
  proof,
  reload,
  onSuccess,
}: {
  manuscript: Manuscript;
  proof: AuthorProofView;
  reload: () => Promise<void>;
  onSuccess: (message: string | null) => void;
}) {
  const { authFetch } = useAuth();

  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [showCorrections, setShowCorrections] = useState(false);
  const [correctionNotes, setCorrectionNotes] = useState("");
  const [annotatedUploadBusy, setAnnotatedUploadBusy] = useState(false);
  const [annotatedOpening, setAnnotatedOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openProof() {
    if (opening) return;

    setOpening(true);
    setError(null);

    try {
      const payload = await parseResponse<{ url: string }>(
        await authFetch(`/files/${proof.proofFileId}/signed-url`),
      );

      const link = document.createElement("a");
      link.href = payload.url;
      link.rel = "noopener noreferrer";
      link.target = "_blank";
      link.click();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to open the production proof.",
      );
    } finally {
      setOpening(false);
    }
  }

  async function openAnnotatedProof() {
    if (annotatedOpening || !proof.authorAnnotatedProofFileId) {
      return;
    }

    setAnnotatedOpening(true);
    setError(null);

    try {
      const payload = await parseResponse<{ url: string }>(
        await authFetch(
          `/files/${proof.authorAnnotatedProofFileId}/signed-url`,
        ),
      );

      const link = document.createElement("a");
      link.href = payload.url;
      link.rel = "noopener noreferrer";
      link.target = "_blank";
      link.click();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to open the annotated proof.",
      );
    } finally {
      setAnnotatedOpening(false);
    }
  }

  async function uploadAnnotatedProof(file: File) {
    if (annotatedUploadBusy || busy) return;

    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("Please select a PDF file containing your proof annotations.");
      return;
    }

    setAnnotatedUploadBusy(true);
    setError(null);
    onSuccess(null);

    try {
      const checksum = await revisionSha256(file);

      const initiated = await parseResponse<{
        file: {
          id: string;
        };
        uploadUrl: string;
        headers: Record<string, string>;
        productionRecordId: string;
      }>(
        await authFetch(
          `/files/production/manuscript/${manuscript.id}/initiate-author-annotated-proof-upload`,
          {
            method: "POST",
            body: JSON.stringify({
              filename: file.name,
              mimeType: "application/pdf",
              sizeBytes: file.size,
              checksum,
            }),
          },
        ),
      );

      const uploaded = await fetch(initiated.uploadUrl, {
        method: "PUT",
        headers: initiated.headers,
        body: file,
      });

      if (!uploaded.ok) {
        throw new Error(`Upload failed for ${file.name}.`);
      }

      await parseResponse(
        await authFetch(
          `/files/production/${initiated.file.id}/finalize-author-annotated-proof-upload`,
          {
            method: "POST",
            body: JSON.stringify({
              checksum,
            }),
          },
        ),
      );

      onSuccess("Annotated proof PDF uploaded successfully.");

      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to upload the annotated proof.",
      );
    } finally {
      setAnnotatedUploadBusy(false);
    }
  }

  async function respond(response: "APPROVE" | "REQUEST_CORRECTIONS") {
    if (busy || annotatedUploadBusy) return;

    const notes = correctionNotes.trim();

    if (
      response === "REQUEST_CORRECTIONS" &&
      !notes &&
      !proof.authorAnnotatedProofFileId
    ) {
      setError(
        "Please provide correction notes, upload an annotated proof PDF, or provide both.",
      );
      return;
    }

    setBusy(true);
    setError(null);
    onSuccess(null);

    try {
      await parseResponse(
        await authFetch(
          `/production/manuscript/${manuscript.id}/author-proof-response`,
          {
            method: "POST",
            body: JSON.stringify({
              response,
              ...(response === "REQUEST_CORRECTIONS" && notes
                ? {
                    correctionNotes: notes,
                  }
                : {}),
            }),
          },
        ),
      );

      onSuccess(
        response === "APPROVE"
          ? "The production proof has been approved successfully."
          : "Your requested proof corrections have been submitted.",
      );

      setCorrectionNotes("");
      setShowCorrections(false);

      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to submit the proof response.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">
            Production proof
          </p>

          <h3 className="mt-1 text-lg font-semibold text-stone-950">
            Author Proof Review
          </h3>

          <p className="mt-1 max-w-3xl text-sm leading-6 text-stone-600">
            Review the production proof carefully before publication.
          </p>
        </div>

        <StatusBadge
          tone={
            proof.authorProofStatus === "APPROVED"
              ? "green"
              : proof.authorProofStatus === "CORRECTIONS_REQUESTED"
                ? "yellow"
                : "blue"
          }
        >
          {formatStatus(proof.authorProofStatus)}
        </StatusBadge>
      </div>

      {error ? (
        <div className="mt-4">
          <ErrorNotice message={error} />
        </div>
      ) : null}

      <div className="mt-5 rounded-lg border border-stone-200 bg-stone-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileText
              size={20}
              className="mt-0.5 shrink-0 text-stone-700"
              aria-hidden="true"
            />

            <div>
              <p className="text-sm font-semibold text-stone-950">
                {proof.proof.originalFilename}
              </p>

              <p className="mt-1 text-xs text-stone-500">
                Sent {new Date(proof.proofsSentAt).toLocaleString()}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            disabled={opening}
            onClick={() => void openProof()}
          >
            <Download size={15} aria-hidden="true" />
            {opening ? "Opening..." : "Open Proof"}
          </Button>
        </div>
      </div>

      {proof.authorProofApprovedAt ? (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-medium text-emerald-900">
            Proof approved on{" "}
            {new Date(proof.authorProofApprovedAt).toLocaleString()}.
          </p>
        </div>
      ) : null}

      {proof.authorCorrectionNotes ? (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
            Requested corrections
          </p>

          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-amber-950">
            {proof.authorCorrectionNotes}
          </p>
        </div>
      ) : null}

      {proof.authorAnnotatedProofFile && !proof.canRespond ? (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
            Annotated proof
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-amber-950">
              {proof.authorAnnotatedProofFile.originalFilename}
            </p>

            <Button
              type="button"
              variant="secondary"
              disabled={annotatedOpening}
              onClick={() => void openAnnotatedProof()}
            >
              <Download size={15} aria-hidden="true" />
              {annotatedOpening ? "Opening..." : "Open Annotated Proof"}
            </Button>
          </div>
        </div>
      ) : null}

      {proof.canRespond ? (
        <div className="mt-5 border-t border-stone-200 pt-5">
          {showCorrections ? (
            <div className="grid gap-4">
              <label className="block text-sm font-medium text-stone-700">
                Correction notes
                <textarea
                  className="mt-2"
                  rows={6}
                  value={correctionNotes}
                  disabled={busy || annotatedUploadBusy}
                  placeholder="Optionally describe the corrections that should be made to the proof."
                  onChange={(event) => setCorrectionNotes(event.target.value)}
                />
                <span className="mt-1 block text-xs font-normal text-stone-500">
                  You may provide correction notes, an annotated PDF, or both.
                </span>
              </label>

              <div className="rounded-lg border border-stone-200 bg-stone-50 p-4">
                <p className="text-sm font-semibold text-stone-950">
                  Annotated proof PDF
                </p>

                <p className="mt-1 text-xs leading-5 text-stone-500">
                  Upload the proof with comments or annotations showing the
                  requested production corrections.
                </p>

                {proof.authorAnnotatedProofFile ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-stone-200 bg-white p-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText
                        size={18}
                        className="shrink-0 text-stone-700"
                        aria-hidden="true"
                      />

                      <span className="truncate text-sm font-medium text-stone-900">
                        {proof.authorAnnotatedProofFile.originalFilename}
                      </span>
                    </div>

                    <Button
                      type="button"
                      variant="secondary"
                      disabled={annotatedOpening}
                      onClick={() => void openAnnotatedProof()}
                    >
                      <Download size={15} aria-hidden="true" />
                      {annotatedOpening ? "Opening..." : "Open Annotated Proof"}
                    </Button>
                  </div>
                ) : null}

                <div className="mt-3">
                  <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 hover:bg-stone-50">
                    <FileText size={15} aria-hidden="true" />

                    {annotatedUploadBusy
                      ? "Uploading..."
                      : proof.authorAnnotatedProofFile
                        ? "Replace Annotated Proof"
                        : "Upload Annotated Proof PDF"}

                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      className="sr-only"
                      disabled={busy || annotatedUploadBusy}
                      onChange={(event) => {
                        const file = event.target.files?.[0];

                        event.currentTarget.value = "";

                        if (file) {
                          void uploadAnnotatedProof(file);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-2">
            {!showCorrections ? (
              <>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => void respond("APPROVE")}
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  {busy ? "Submitting..." : "Approve Proof"}
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setShowCorrections(true)}
                >
                  Request Corrections
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  disabled={
                    busy ||
                    annotatedUploadBusy ||
                    (!correctionNotes.trim() &&
                      !proof.authorAnnotatedProofFileId)
                  }
                  onClick={() => void respond("REQUEST_CORRECTIONS")}
                >
                  <Send size={16} aria-hidden="true" />

                  {busy ? "Submitting..." : "Submit Corrections"}
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy || annotatedUploadBusy}
                  onClick={() => {
                    setShowCorrections(false);
                    setCorrectionNotes("");
                    setError(null);
                  }}
                >
                  Cancel
                </Button>
              </>
            )}
          </div>

          <p className="mt-3 text-xs leading-5 text-stone-500">
            Only the submitting author can submit the final proof response.
          </p>
        </div>
      ) : (
        <p className="mt-4 text-xs leading-5 text-stone-500">
          The proof is available for review. Only the submitting author can
          submit the final response.
        </p>
      )}
    </section>
  );
}
type AuthorVisibleDecision = {
  id: string;
  manuscriptId: string;
  versionId: string;
  decisionType: string;
  decisionDate: string;
  decisionLetter: string;
  includedReviewerComments: string[] | null;
  revisionDueAt: string | null;
};

type RevisionUploadCategory =
  | "CLEAN_REVISION"
  | "AUTHOR_RESPONSE_LETTER"
  | "MARKED_REVISION"
  | "REVISED_MANUSCRIPT";

async function revisionSha256(file: File) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await file.arrayBuffer(),
  );

  return Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

function revisionMimeType(file: File) {
  if (file.type) return file.type;

  const name = file.name.toLowerCase();

  if (name.endsWith(".pdf")) return "application/pdf";
  if (name.endsWith(".doc")) return "application/msword";
  if (name.endsWith(".docx")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  if (name.endsWith(".txt")) return "text/plain";

  return "application/octet-stream";
}

function AuthorRevisionPanel({
  manuscript,
  reload,
  onSuccess,
}: {
  manuscript: Manuscript;
  reload: () => Promise<void>;
  onSuccess: (message: string | null) => void;
}) {
  const { authFetch, hasPermission } = useAuth();
  const [decision, setDecision] = useState<AuthorVisibleDecision | null>(null);
  const [loadingDecision, setLoadingDecision] = useState(false);
  const [startingRevision, setStartingRevision] = useState(false);
  const [revisionFiles, setRevisionFiles] = useState<ManuscriptFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [uploadingCategory, setUploadingCategory] =
    useState<RevisionUploadCategory | null>(null);
  const [submittingRevision, setSubmittingRevision] = useState(false);
  const [revisionError, setRevisionError] = useState<string | null>(null);

  const revisionRequested =
    manuscript.status === "MINOR_REVISION_REQUESTED" ||
    manuscript.status === "MAJOR_REVISION_REQUESTED";

  useEffect(() => {
    if (!revisionRequested) {
      setDecision(null);
      return;
    }

    let cancelled = false;

    async function loadDecision() {
      setLoadingDecision(true);
      setRevisionError(null);

      try {
        const decisions = await parseResponse<AuthorVisibleDecision[]>(
          await authFetch("/decisions"),
        );

        const latestDecision = decisions.find(
          (item) => item.manuscriptId === manuscript.id,
        );

        if (!cancelled) {
          setDecision(latestDecision ?? null);
        }
      } catch (reason) {
        if (!cancelled) {
          setRevisionError(
            reason instanceof Error
              ? reason.message
              : "Unable to load the editorial decision.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingDecision(false);
        }
      }
    }

    void loadDecision();

    return () => {
      cancelled = true;
    };
  }, [authFetch, manuscript.id, revisionRequested]);

  const revisionDraftCreated =
    Boolean(decision) &&
    Boolean(manuscript.currentVersion?.id) &&
    manuscript.currentVersion?.id !== decision?.versionId;

  useEffect(() => {
    if (!revisionDraftCreated) {
      setRevisionFiles([]);
      return;
    }

    let cancelled = false;

    async function loadFiles() {
      setFilesLoading(true);

      try {
        const loaded = await parseResponse<ManuscriptFile[]>(
          await authFetch(`/files/manuscript/${manuscript.id}`),
        );

        if (!cancelled) {
          setRevisionFiles(loaded);
        }
      } catch (reason) {
        if (!cancelled) {
          setRevisionError(
            reason instanceof Error
              ? reason.message
              : "Unable to load revision files.",
          );
        }
      } finally {
        if (!cancelled) {
          setFilesLoading(false);
        }
      }
    }

    void loadFiles();

    return () => {
      cancelled = true;
    };
  }, [authFetch, manuscript.id, revisionDraftCreated]);

  if (!revisionRequested) {
    return null;
  }

  const currentRevisionFiles = manuscript.currentVersion
    ? revisionFiles.filter(
        (file) => file.versionId === manuscript.currentVersion?.id,
      )
    : [];

  const cleanRevision = currentRevisionFiles.find(
    (file) =>
      file.category === "CLEAN_REVISION" &&
      file.processingStatus !== "PENDING_UPLOAD",
  );

  const responseLetter = currentRevisionFiles.find(
    (file) =>
      file.category === "AUTHOR_RESPONSE_LETTER" &&
      file.processingStatus !== "PENDING_UPLOAD",
  );

  const markedRevision = currentRevisionFiles.find(
    (file) =>
      file.category === "MARKED_REVISION" &&
      file.processingStatus !== "PENDING_UPLOAD",
  );

  const revisedManuscript = currentRevisionFiles.find(
    (file) =>
      file.category === "REVISED_MANUSCRIPT" &&
      file.processingStatus !== "PENDING_UPLOAD",
  );

  async function refreshRevisionFiles() {
    const loaded = await parseResponse<ManuscriptFile[]>(
      await authFetch(`/files/manuscript/${manuscript.id}`),
    );

    setRevisionFiles(loaded);
  }

  async function startRevision() {
    if (!hasPermission(PERMISSIONS.revisionsSubmit)) {
      setRevisionError("You do not have permission to start a revision.");
      return;
    }

    const confirmed = window.confirm(
      "Start preparing the revised submission? A new manuscript version will be created.",
    );

    if (!confirmed) return;

    setStartingRevision(true);
    setRevisionError(null);

    try {
      await parseResponse(
        await authFetch(`/revisions/manuscript/${manuscript.id}/start`, {
          method: "POST",
        }),
      );

      onSuccess("Revision draft created successfully.");
      await reload();
    } catch (reason) {
      setRevisionError(
        reason instanceof Error
          ? reason.message
          : "Unable to start the manuscript revision.",
      );
    } finally {
      setStartingRevision(false);
    }
  }

  async function uploadRevisionFile(
    category: RevisionUploadCategory,
    file: File,
  ) {
    if (!manuscript.currentVersion?.id) {
      setRevisionError("The revision version is unavailable.");
      return;
    }

    setUploadingCategory(category);
    setRevisionError(null);

    try {
      const checksum = await revisionSha256(file);
      const mimeType = revisionMimeType(file);

      if (mimeType === "application/octet-stream") {
        throw new Error(
          "Unsupported file type. Upload a PDF, DOC, DOCX, or TXT file.",
        );
      }

      const initiated = await parseResponse<{
        file: { id: string };
        uploadUrl: string;
        headers: Record<string, string>;
      }>(
        await authFetch(`/files/manuscript/${manuscript.id}/initiate-upload`, {
          method: "POST",
          body: JSON.stringify({
            versionId: manuscript.currentVersion.id,
            filename: file.name,
            mimeType,
            sizeBytes: file.size,
            category,
            checksum,
          }),
        }),
      );

      const uploaded = await fetch(initiated.uploadUrl, {
        method: "PUT",
        headers: initiated.headers,
        body: file,
      });

      if (!uploaded.ok) {
        throw new Error(`Upload failed for ${file.name}.`);
      }

      await parseResponse(
        await authFetch(`/files/${initiated.file.id}/finalize-upload`, {
          method: "POST",
          body: JSON.stringify({
            checksum,
            metadataSanitizationConfirmed: true,
          }),
        }),
      );

      await refreshRevisionFiles();
      onSuccess(`${file.name} uploaded successfully.`);
    } catch (reason) {
      setRevisionError(
        reason instanceof Error
          ? reason.message
          : "Unable to upload the revision file.",
      );
    } finally {
      setUploadingCategory(null);
    }
  }

  async function submitRevision() {
    if (!cleanRevision || !responseLetter) {
      setRevisionError(
        "Upload both the clean revised manuscript and the response to reviewers and editors before submitting.",
      );
      return;
    }

    const confirmed = window.confirm(
      "Submit this revised manuscript? The revision version will be locked and returned to the editorial and peer-review workflow.",
    );

    if (!confirmed) return;

    setSubmittingRevision(true);
    setRevisionError(null);

    try {
      await parseResponse(
        await authFetch(`/revisions/manuscript/${manuscript.id}/submit`, {
          method: "POST",
        }),
      );

      onSuccess("Revised manuscript submitted successfully.");
      await reload();
    } catch (reason) {
      setRevisionError(
        reason instanceof Error
          ? reason.message
          : "Unable to submit the revised manuscript.",
      );
    } finally {
      setSubmittingRevision(false);
    }
  }

  function uploadCard(
    category: RevisionUploadCategory,
    title: string,
    description: string,
    required: boolean,
    uploadedFile?: ManuscriptFile,
  ) {
    const uploading = uploadingCategory === category;

    return (
      <div className="rounded-md border border-stone-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h5 className="text-sm font-semibold text-stone-950">
              {title}
              {required ? (
                <span className="ml-2 text-xs font-medium text-red-700">
                  Required
                </span>
              ) : (
                <span className="ml-2 text-xs font-normal text-stone-500">
                  Optional
                </span>
              )}
            </h5>
            <p className="mt-1 text-xs leading-5 text-stone-600">
              {description}
            </p>
          </div>

          {uploadedFile ? (
            <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800">
              Uploaded
            </span>
          ) : null}
        </div>

        {uploadedFile ? (
          <div className="mt-3 rounded-md bg-stone-50 px-3 py-2 text-sm text-stone-700">
            <span className="font-medium">{uploadedFile.originalFilename}</span>
            <span className="ml-2 text-xs text-stone-500">
              {formatStatus(uploadedFile.processingStatus)}
            </span>
          </div>
        ) : null}

        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-900 hover:bg-stone-50">
          <FileText size={16} aria-hidden="true" />
          {uploading
            ? "Uploading..."
            : uploadedFile
              ? "Replace file"
              : "Choose file"}
          <input
            className="sr-only"
            type="file"
            accept=".pdf,.doc,.docx,.txt"
            disabled={Boolean(uploadingCategory) || submittingRevision}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.currentTarget.value = "";
              if (file) {
                void uploadRevisionFile(category, file);
              }
            }}
          />
        </label>
      </div>
    );
  }

  return (
    <section className="rounded-md border border-amber-200 bg-amber-50 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
            Editorial Decision
          </p>
          <h3 className="mt-1 text-lg font-semibold text-stone-950">
            {decision
              ? formatStatus(decision.decisionType)
              : "Revision Requested"}
          </h3>
          {decision?.decisionDate ? (
            <p className="mt-1 text-sm text-stone-600">
              Decision date:{" "}
              {new Date(decision.decisionDate).toLocaleDateString()}
            </p>
          ) : null}
        </div>

        {decision?.revisionDueAt ? (
          <div className="rounded-md border border-amber-300 bg-white px-4 py-3">
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              Revision Due Date
            </p>
            <p className="mt-1 font-semibold text-stone-950">
              {new Date(decision.revisionDueAt).toLocaleDateString()}
            </p>
          </div>
        ) : null}
      </div>

      {loadingDecision ? (
        <p className="mt-4 text-sm text-stone-600">
          Loading editorial decision...
        </p>
      ) : null}

      {revisionError ? (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {revisionError}
        </div>
      ) : null}

      {decision ? (
        <>
          <div className="mt-5 border-t border-amber-200 pt-5">
            <h4 className="text-sm font-semibold text-stone-950">
              Decision Letter
            </h4>
            <div className="mt-2 whitespace-pre-wrap text-sm leading-6 text-stone-700">
              {decision.decisionLetter}
            </div>
          </div>

          {decision.includedReviewerComments?.length ? (
            <div className="mt-5 border-t border-amber-200 pt-5">
              <h4 className="text-sm font-semibold text-stone-950">
                Reviewer Comments
              </h4>
              <p className="mt-1 text-xs text-stone-500">
                Reviewer identities and confidential editorial comments are not
                disclosed.
              </p>

              <div className="mt-3 grid gap-4">
                {decision.includedReviewerComments.map((comment, index) => (
                  <div
                    key={`${decision.id}-reviewer-${index}`}
                    className="rounded-md border border-stone-200 bg-white p-4"
                  >
                    <div className="whitespace-pre-wrap text-sm leading-6 text-stone-700">
                      {comment}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-5 border-t border-amber-200 pt-5">
            {revisionDraftCreated ? (
              <div className="grid gap-5">
                <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4">
                  <p className="font-medium text-emerald-900">
                    Revision draft created
                  </p>
                  <p className="mt-1 text-sm text-emerald-800">
                    Current version: {manuscript.currentVersion?.versionId}.
                  </p>
                </div>

                <section className="rounded-md border border-stone-200 bg-white p-5">
                  <h4 className="text-base font-semibold text-stone-950">
                    Prepare Revised Submission
                  </h4>
                  <p className="mt-2 text-sm leading-6 text-stone-600">
                    Upload the revised manuscript together with a point-by-point
                    response explaining how the reviewer comments available in
                    the manuscript system and any editorial requirements have
                    been addressed.
                  </p>

                  {filesLoading ? (
                    <p className="mt-4 text-sm text-stone-600">
                      Loading revision files...
                    </p>
                  ) : null}

                  <div className="mt-5 grid gap-4 lg:grid-cols-2">
                    {uploadCard(
                      "CLEAN_REVISION",
                      "Clean Revised Manuscript",
                      "Upload the clean version of the revised manuscript without tracked changes or editorial markup.",
                      true,
                      cleanRevision,
                    )}

                    {uploadCard(
                      "AUTHOR_RESPONSE_LETTER",
                      "Response to Reviewers and Editors",
                      "Provide a point-by-point response to the reviewer comments available in the manuscript system and to any additional editorial requirements communicated in the decision letter.",
                      true,
                      responseLetter,
                    )}

                    {uploadCard(
                      "MARKED_REVISION",
                      "Marked / Tracked Revision",
                      "Optional version showing the changes made in response to the review and editorial requests.",
                      false,
                      markedRevision,
                    )}

                    {uploadCard(
                      "REVISED_MANUSCRIPT",
                      "Additional Revised Manuscript File",
                      "Optional additional manuscript file when required for the revision package.",
                      false,
                      revisedManuscript,
                    )}
                  </div>

                  <div className="mt-5 border-t border-stone-200 pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="text-sm text-stone-600">
                        <p>
                          Clean revised manuscript:{" "}
                          <strong>
                            {cleanRevision ? "Ready" : "Required"}
                          </strong>
                        </p>
                        <p className="mt-1">
                          Response to reviewers and editors:{" "}
                          <strong>
                            {responseLetter ? "Ready" : "Required"}
                          </strong>
                        </p>
                      </div>

                      <Button
                        type="button"
                        disabled={
                          submittingRevision ||
                          Boolean(uploadingCategory) ||
                          !cleanRevision ||
                          !responseLetter
                        }
                        onClick={() => void submitRevision()}
                      >
                        <Send size={16} aria-hidden="true" />
                        {submittingRevision
                          ? "Submitting Revision..."
                          : "Submit Revision"}
                      </Button>
                    </div>
                  </div>
                </section>
              </div>
            ) : (
              <Button
                type="button"
                disabled={startingRevision || !decision}
                onClick={() => void startRevision()}
              >
                <Pencil size={16} aria-hidden="true" />
                {startingRevision ? "Starting Revision..." : "Start Revision"}
              </Button>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}

function FinalEditorialDecisionPanel({
  manuscript,
  files,
  rounds,
  reload,
}: {
  manuscript: Manuscript;
  files: ManuscriptFile[];
  rounds: ReviewRound[];
  reload: () => Promise<void>;
}) {
  const { activeRole, authFetch, hasPermission } = useAuth();
  const [decisionType, setDecisionType] = useState("");
  const [decisionLetter, setDecisionLetter] = useState("");
  const [decisionLetterLoading, setDecisionLetterLoading] = useState(false);
  const [revisionDueDate, setRevisionDueDate] = useState("");
  const [defaultRevisionDays, setDefaultRevisionDays] = useState<number | null>(
    null,
  );
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewPayloads, setReviewPayloads] = useState<
    EditorialReviewPayload[]
  >([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState<string | null>(null);

  const round =
    [...rounds].sort((a, b) => b.roundNumber - a.roundNumber)[0] ?? null;

  const canMakeFinalDecision =
    activeRole === ROLE_KEYS.managingEditor &&
    hasPermission(PERMISSIONS.decisionsApprove) &&
    manuscript.status === "AWAITING_EDITORIAL_DECISION";

  useEffect(() => {
    if (!canMakeFinalDecision || !manuscript.journalId) {
      setDefaultRevisionDays(null);
      return;
    }

    let cancelled = false;

    async function loadRevisionPolicy() {
      try {
        const response = await authFetch(
          `/settings/journal/${manuscript.journalId}/review-policy`,
        );

        if (!response.ok) {
          throw new Error(await response.text());
        }

        const policy = (await response.json()) as {
          defaultRevisionDays: number;
        };

        if (!cancelled) {
          setDefaultRevisionDays(policy.defaultRevisionDays);
        }
      } catch {
        if (!cancelled) {
          setDefaultRevisionDays(null);
        }
      }
    }

    void loadRevisionPolicy();

    return () => {
      cancelled = true;
    };
  }, [authFetch, canMakeFinalDecision, manuscript.journalId]);
  async function loadDecisionLetterPreview(nextDecisionType: string) {
    if (!nextDecisionType) {
      setDecisionLetter("");
      return;
    }

    setDecisionLetterLoading(true);
    setError(null);

    try {
      const result = await parseResponse<{
        decisionLetter: string;
      }>(
        await authFetch("/decisions/preview-letter", {
          method: "POST",
          body: JSON.stringify({
            manuscriptId: manuscript.id,
            decisionType: nextDecisionType,
          }),
        }),
      );

      setDecisionLetter(result.decisionLetter);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to generate the decision letter.",
      );
    } finally {
      setDecisionLetterLoading(false);
    }
  }

  useEffect(() => {
    const isRevisionDecision =
      decisionType === "MINOR_REVISION" || decisionType === "MAJOR_REVISION";

    if (!isRevisionDecision || revisionDueDate || !defaultRevisionDays) {
      return;
    }

    const suggestedDueDate = new Date();
    suggestedDueDate.setDate(suggestedDueDate.getDate() + defaultRevisionDays);

    const year = suggestedDueDate.getFullYear();
    const month = String(suggestedDueDate.getMonth() + 1).padStart(2, "0");
    const day = String(suggestedDueDate.getDate()).padStart(2, "0");

    setRevisionDueDate(`${year}-${month}-${day}`);
  }, [decisionType, defaultRevisionDays, revisionDueDate]);

  useEffect(() => {
    if (!canMakeFinalDecision || !round) {
      setReviewPayloads([]);
      return;
    }

    const completedAssignments = round.assignments.filter(
      (assignment) =>
        assignment.status === "COMPLETED" ||
        Boolean(assignment.reviewSubmittedAt),
    );

    if (!completedAssignments.length) {
      setReviewPayloads([]);
      return;
    }

    let cancelled = false;

    async function loadSubmittedReviews() {
      setReviewsLoading(true);
      setReviewsError(null);

      try {
        const payloads = await Promise.all(
          completedAssignments.map((assignment) =>
            authFetch(`/review-reports/assignment/${assignment.id}`).then(
              parseResponse<EditorialReviewPayload>,
            ),
          ),
        );

        if (!cancelled) {
          setReviewPayloads(
            payloads.filter((payload) => payload.reviewReports.length > 0),
          );
        }
      } catch (reason) {
        if (!cancelled) {
          setReviewsError(
            reason instanceof Error
              ? reason.message
              : "Unable to load submitted reviewer reports.",
          );
        }
      } finally {
        if (!cancelled) {
          setReviewsLoading(false);
        }
      }
    }

    void loadSubmittedReviews();

    return () => {
      cancelled = true;
    };
  }, [authFetch, canMakeFinalDecision, round]);

  if (!canMakeFinalDecision) {
    return null;
  }

  if (!round?.handlingEditorRecommendedAt) {
    return (
      <section className="rounded-md border border-amber-200 bg-amber-50 p-5">
        <h3 className="text-base font-semibold text-stone-950">
          Final Editorial Decision
        </h3>
        <p className="mt-2 text-sm text-stone-700">
          A submitted Handling Editor recommendation is required before the
          final editorial decision can be recorded.
        </p>
      </section>
    );
  }

  const revisionDecision =
    decisionType === "MINOR_REVISION" || decisionType === "MAJOR_REVISION";

  const currentVersionRecord =
    manuscript.versions.find(
      (version) => version.id === manuscript.currentVersion?.id,
    ) ?? null;

  const currentVersionFiles = manuscript.currentVersion
    ? files.filter(
        (file) =>
          file.versionId === manuscript.currentVersion?.id ||
          file.versionId === null,
      )
    : files;

  async function submitFinalDecision() {
    if (!manuscript.currentVersion?.id) {
      setError("The current manuscript version is unavailable.");
      return;
    }

    if (!decisionType) {
      setError("Select a final editorial decision.");
      return;
    }

    if (!decisionLetter.trim()) {
      setError("A decision letter is required.");
      return;
    }

    if (revisionDecision && !revisionDueDate) {
      setError("A revision due date is required for revision decisions.");
      return;
    }

    const decisionLabel = formatStatus(decisionType);

    const confirmed = window.confirm(
      `Submit ${decisionLabel} as the final editorial decision? This action will update the manuscript workflow and send the decision letter to the author(s).`,
    );

    if (!confirmed) {
      return;
    }

    setBusy(true);
    setError(null);

    try {
      await parseResponse(
        await authFetch("/decisions", {
          method: "POST",
          body: JSON.stringify({
            manuscriptId: manuscript.id,
            versionId: manuscript.currentVersion.id,
            decisionType,
            decisionLetter: decisionLetter.trim(),
            includedReviewerComments: [],
            ...(revisionDecision
              ? {
                  revisionDueAt: `${revisionDueDate}T23:59:59.999Z`,
                }
              : {}),
            ...(notes.trim()
              ? {
                  notes: notes.trim(),
                }
              : {}),
          }),
        }),
      );

      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to submit the final editorial decision.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-md border border-stone-300 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Managing Editor
          </p>
          <h3 className="mt-1 text-xl font-semibold text-stone-950">
            Final Editorial Review Package
          </h3>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-stone-600">
            Review the manuscript version, peer-review evidence and Handling
            Editor recommendation before recording the journal&apos;s final
            editorial decision.
          </p>
        </div>

        <StatusBadge tone="yellow">Decision required</StatusBadge>
      </div>

      <section className="mt-6 rounded-md border border-stone-200 bg-stone-50 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Current Version for Decision
            </p>

            <h4 className="mt-1 text-lg font-semibold text-stone-950">
              {manuscript.currentVersion?.versionId ?? "Current version"}
            </h4>

            <p className="mt-1 text-sm text-stone-600">
              Version {manuscript.currentVersion?.versionNumber ?? "-"}
              {currentVersionRecord?.submittedAt
                ? ` | Submitted ${new Date(
                    currentVersionRecord.submittedAt,
                  ).toLocaleString()}`
                : ""}
            </p>
          </div>

          <StatusBadge tone="blue">Version under decision</StatusBadge>
        </div>

        <div className="mt-5">
          <ManuscriptFiles files={currentVersionFiles} />
        </div>

        <p className="mt-4 text-xs leading-5 text-stone-500">
          If the final decision is Accept, this is the manuscript version and
          associated file package that will proceed to the production workflow.
        </p>
      </section>

      <section className="mt-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Peer Review Evidence
            </p>
            <h4 className="mt-1 text-lg font-semibold text-stone-950">
              Submitted Reviewer Reports
            </h4>
            <p className="mt-1 text-sm text-stone-600">
              Round {round.roundNumber} | {reviewPayloads.length} submitted
              report{reviewPayloads.length === 1 ? "" : "s"}
            </p>
          </div>
        </div>

        {reviewsLoading ? (
          <p className="mt-4 text-sm text-stone-600">
            Loading reviewer reports...
          </p>
        ) : null}

        {reviewsError ? (
          <div className="mt-4">
            <ErrorNotice message={reviewsError} />
          </div>
        ) : null}

        {!reviewsLoading && !reviewsError && !reviewPayloads.length ? (
          <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            No submitted reviewer report could be loaded for this review round.
          </p>
        ) : null}

        <div className="mt-4 grid gap-6">
          {reviewPayloads.map((payload, reviewerIndex) => {
            const report = payload.reviewReports[0];

            if (!report) {
              return null;
            }

            const criteria = parseEditorialCriteria(report);

            const authorComments = splitEditorialAuthorComments(
              report.commentsToAuthors ?? "",
            );

            const assignment = round.assignments.find(
              (entry) => entry.id === payload.id,
            );

            return (
              <section
                key={payload.id}
                className="rounded-md border border-stone-300 bg-stone-50 p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                      Reviewer {reviewerIndex + 1}
                    </p>

                    <h5 className="mt-1 text-base font-semibold text-stone-950">
                      {assignment?.reviewerName || payload.assignmentId}
                    </h5>

                    <p className="mt-1 text-sm text-stone-600">
                      {payload.assignmentId}
                      {report.submittedAt
                        ? ` | Submitted ${new Date(
                            report.submittedAt,
                          ).toLocaleString()}`
                        : ""}
                    </p>
                  </div>

                  <StatusBadge tone={report.draft ? "yellow" : "green"}>
                    {report.draft ? "Draft" : "Submitted"}
                  </StatusBadge>
                </div>

                <div className="mt-5">
                  <h6 className="font-semibold text-stone-900">
                    Evaluation Criteria
                  </h6>

                  <div className="mt-3 overflow-x-auto border border-stone-200 bg-white">
                    <table className="w-full min-w-[900px] text-left text-sm">
                      <thead className="bg-stone-50 text-xs uppercase text-stone-500">
                        <tr>
                          <th className="px-3 py-3">Criterion</th>
                          <th className="px-3 py-3">Rating</th>
                          <th className="px-3 py-3">Reviewer Comment</th>
                        </tr>
                      </thead>

                      <tbody>
                        {criteria.map((item) => (
                          <tr
                            key={item.index}
                            className="border-t border-stone-100 align-top"
                          >
                            <td className="px-3 py-3 font-medium text-stone-800">
                              {item.index + 1}.{" "}
                              {editorialEvaluationCriteria[item.index]}
                            </td>

                            <td className="px-3 py-3">
                              {humanizeReviewRating(item.rating)}
                            </td>

                            <td className="whitespace-pre-wrap px-3 py-3 text-stone-700">
                              {item.comment || "-"}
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
                    <h6 className="font-semibold text-amber-950">
                      Confidential Comments to the Editor
                    </h6>

                    <StatusBadge tone="yellow">EDITOR ONLY</StatusBadge>
                  </div>

                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-amber-950">
                    {report.confidentialCommentsToEditor?.trim() ||
                      "No confidential comments were submitted."}
                  </p>
                </section>

                <section className="mt-5 rounded-md border border-stone-200 bg-white p-4">
                  <h6 className="font-semibold text-stone-900">
                    Reviewer Editorial Recommendation
                  </h6>

                  <p className="mt-2 text-sm font-medium text-stone-900">
                    {formatStatus(
                      report.recommendationCode ?? report.recommendation,
                    )}
                  </p>

                  <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-stone-500">
                    Rationale for Recommendation
                  </p>

                  <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-stone-700">
                    {authorComments.rationale || "No rationale provided."}
                  </p>
                </section>
              </section>
            );
          })}
        </div>
      </section>

      <section className="mt-6 rounded-md border border-stone-200 bg-stone-50 p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
          Handling Editor Recommendation
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <p className="text-base font-semibold text-stone-950">
            {formatStatus(round.handlingEditorRecommendation ?? "")}
          </p>

          <StatusBadge tone="blue">Submitted</StatusBadge>
        </div>

        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-stone-700">
          {round.handlingEditorRationale?.trim() || "No rationale recorded."}
        </p>

        <p className="mt-3 text-xs text-stone-500">
          Submitted{" "}
          {new Date(round.handlingEditorRecommendedAt).toLocaleString()}
        </p>
      </section>

      <section className="mt-7 border-t border-stone-300 pt-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Managing Editor Decision
          </p>

          <h4 className="mt-1 text-lg font-semibold text-stone-950">
            Final Editorial Decision
          </h4>

          <p className="mt-1 text-sm text-stone-600">
            Record the final decision after reviewing the complete editorial
            package above.
          </p>
        </div>

        {error ? (
          <div
            className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            role="alert"
          >
            {error}
          </div>
        ) : null}

        <div className="mt-5 grid gap-5">
          <label className="text-sm font-medium text-stone-700">
            Final Decision
            <select
              className="mt-1"
              value={decisionType}
              disabled={busy}
              onChange={(event) => {
                const value = event.target.value;
                setDecisionType(value);
                void loadDecisionLetterPreview(value);

                if (value !== "MINOR_REVISION" && value !== "MAJOR_REVISION") {
                  setRevisionDueDate("");
                }
              }}
            >
              <option value="">Select final decision</option>
              <option value="ACCEPT">Accept</option>
              <option value="MINOR_REVISION">Minor Revision</option>
              <option value="MAJOR_REVISION">Major Revision</option>
              <option value="REJECT">Reject</option>
            </select>
          </label>

          <label className="text-sm font-medium text-stone-700">
            Decision Letter
            <p className="mb-1 mt-1 text-xs font-normal text-stone-500">
              The official decision letter is generated automatically from the
              manuscript, journal, author, and Managing Editor data. You may
              edit the text before submitting the final decision. Reviewer
              comments remain available to the author(s) in the manuscript
              system.
            </p>
            <textarea
              className="mt-1"
              rows={10}
              value={decisionLetter}
              disabled={busy || decisionLetterLoading}
              onChange={(event) => setDecisionLetter(event.target.value)}
              placeholder={
                decisionLetterLoading
                  ? "Generating official decision letter..."
                  : "Select a final decision to generate the letter..."
              }
            />
          </label>

          {revisionDecision ? (
            <label className="text-sm font-medium text-stone-700">
              Revision Due Date
              {defaultRevisionDays ? (
                <p className="mb-1 mt-1 text-xs font-normal text-stone-500">
                  Suggested from Journal Settings: {defaultRevisionDays} days.
                  You may adjust this date when editorial circumstances require
                  it.
                </p>
              ) : null}
              <input
                className="mt-1"
                type="date"
                value={revisionDueDate}
                disabled={busy}
                onChange={(event) => setRevisionDueDate(event.target.value)}
              />
            </label>
          ) : null}

          <label className="text-sm font-medium text-stone-700">
            Internal Notes
            <p className="mb-1 mt-1 text-xs font-normal text-stone-500">
              Optional internal editorial notes. These are not part of the
              author decision letter.
            </p>
            <textarea
              className="mt-1"
              rows={4}
              value={notes}
              disabled={busy}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-5">
          <p className="max-w-2xl text-xs leading-5 text-stone-500">
            Submitting the decision creates an immutable editorial decision
            record, updates the manuscript workflow and queues the author
            notification email. An Accept decision moves the manuscript to the
            production stage.
          </p>

          <Button
            type="button"
            disabled={
              busy ||
              !decisionType ||
              !decisionLetter.trim() ||
              (revisionDecision && !revisionDueDate)
            }
            onClick={() => void submitFinalDecision()}
          >
            <Send size={16} aria-hidden="true" />
            {busy ? "Submitting..." : "Submit Final Decision"}
          </Button>
        </div>
      </section>
    </section>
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
                ? ` | ORCID ${entry.orcidSnapshot ?? entry.author.orcid}`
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
  reviewRounds,
  canScreen,
  canAssign,
  reload,
  onSuccess,
}: {
  manuscript: Manuscript;
  screenings: ScreeningRecord[];
  assignments: EditorAssignment[];
  reviewRounds: ReviewRound[];
  canScreen: boolean;
  canAssign: boolean;
  reload: () => Promise<void>;
  onSuccess: (message: string) => void;
}) {
  const activeAssignment = assignments.find((assignment) => assignment.active);
  const preparationRound = reviewRounds.find(
    (round) => round.status === "PREPARATION",
  );
  const actionMode = editorialActionMode(
    manuscript.status,
    canScreen,
    canAssign,
    Boolean(activeAssignment),
  );
  if (preparationRound && canAssign) {
    return (
      <section className="border-y border-stone-200 bg-white py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Revision review round
            </p>
            <h3 className="mt-1 text-base font-semibold text-stone-950">
              Automatic editorial continuity
            </h3>
            <p className="mt-1 text-sm text-stone-600">
              Handling Editor continuity is managed automatically for revised
              review rounds.
            </p>
            <p className="mt-2 text-sm text-stone-600">
              This round is in a legacy preparation state. No Handling Editor
              confirmation is required.
            </p>
          </div>

          <StatusBadge tone={statusTone(preparationRound.status)}>
            {formatStatus(preparationRound.status)}
          </StatusBadge>
        </div>
      </section>
    );
  }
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
                {editor.fullName} | {editor._count.editorAssignments} active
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
  const [selectedReviewerIds, setSelectedReviewerIds] = useState<string[]>([]);
  const [selectedReviewerCandidates, setSelectedReviewerCandidates] = useState<
    ReviewerCandidate[]
  >([]);
  const [replacementReason, setReplacementReason] = useState("");
  const [invitationDeadlineDates, setInvitationDeadlineDates] = useState<
    Record<string, string>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editorialRecommendation, setEditorialRecommendation] = useState("");
  const [editorialRationale, setEditorialRationale] = useState("");
  const [reviewLoadingId, setReviewLoadingId] = useState<string | null>(null);
  const [selectedReview, setSelectedReview] =
    useState<EditorialReviewPayload | null>(null);

  const selectedReviewer =
    reviewers.find((reviewer) => reviewer.id === reviewerId) ?? null;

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

  useEffect(() => {
    const latestRound = rounds[0];

    if (
      !latestRound ||
      latestRound.roundNumber < 2 ||
      latestRound.status !== "REVIEWER_SELECTION"
    ) {
      return;
    }

    setSelectedReviewerIds(
      latestRound.assignments
        .filter(
          (assignment) =>
            assignment.status === "DRAFT" &&
            !assignment.active &&
            Boolean(assignment.reviewerId),
        )
        .map((assignment) => assignment.reviewerId),
    );
  }, [rounds]);
  async function startInitialReview() {
    setBusy(true);
    setError(null);
    try {
      await parseResponse(
        await authFetch(
          `/editorial-recommendations/manuscript/${manuscript.id}/initial-review/start`,
          { method: "POST" },
        ),
      );
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to start initial editorial review.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitEditorialRecommendation() {
    if (!editorialRecommendation || !editorialRationale.trim()) {
      setError("Select a recommendation and provide the editorial rationale.");
      return;
    }

    setBusy(true);
    setError(null);

    try {
      await parseResponse(
        await authFetch(
          `/editorial-recommendations/manuscript/${manuscript.id}`,
          {
            method: "POST",
            body: JSON.stringify({
              recommendation: editorialRecommendation,
              rationale: editorialRationale.trim(),
            }),
          },
        ),
      );

      setEditorialRecommendation("");
      setEditorialRationale("");
      await reload();
      await loadRounds();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to submit the Handling Editor recommendation.",
      );
    } finally {
      setBusy(false);
    }
  }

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
      await loadRounds();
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

  function addReviewerToSet() {
    if (!reviewerId) return;

    const candidate = reviewers.find((reviewer) => reviewer.id === reviewerId);

    if (!candidate) return;

    setSelectedReviewerIds((current) =>
      current.includes(reviewerId) ? current : [...current, reviewerId],
    );

    setSelectedReviewerCandidates((current) =>
      current.some((reviewer) => reviewer.id === reviewerId)
        ? current
        : [...current, candidate],
    );
  }

  function removeReviewerFromSet(reviewerId: string) {
    setSelectedReviewerIds((current) =>
      current.filter((id) => id !== reviewerId),
    );

    setSelectedReviewerCandidates((current) =>
      current.filter((reviewer) => reviewer.id !== reviewerId),
    );
  }
  function toggleReviewer(reviewerId: string) {
    setSelectedReviewerIds((current) =>
      current.includes(reviewerId)
        ? current.filter((id) => id !== reviewerId)
        : [...current, reviewerId],
    );
  }

  async function confirmReviewerSet() {
    const round = rounds[0];

    if (!round || !manuscript.currentVersion) {
      return;
    }

    const retainedReviewerCount = round.assignments.filter(
      (assignment) =>
        assignment.active &&
        !["DECLINED", "CANCELLED", "COMPLETED"].includes(assignment.status),
    ).length;

    const reviewersStillNeeded = Math.max(
      0,
      round.requiredReviewCount - retainedReviewerCount,
    );

    if (selectedReviewerIds.length < reviewersStillNeeded) {
      setError(
        `Select ${reviewersStillNeeded} additional Reviewer${reviewersStillNeeded === 1 ? "" : "s"} before confirming the final set.`,
      );
      return;
    }

    setBusy(true);
    setError(null);

    try {
      await parseResponse(
        await authFetch("/reviewer-assignments/confirm-set", {
          method: "POST",
          body: JSON.stringify({
            manuscriptId: manuscript.id,
            versionId: manuscript.currentVersion.id,
            reviewRoundId: round.id,
            reviewerIds: selectedReviewerIds,
          }),
        }),
      );

      await loadRounds();
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to confirm the Reviewer set.",
      );
    } finally {
      setBusy(false);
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
  async function extendInvitationDeadline(assignmentId: string) {
    const selectedDate = invitationDeadlineDates[assignmentId];

    if (!selectedDate) {
      setError("Select a new invitation response deadline.");
      return;
    }

    const newDueAt = new Date(`${selectedDate}T23:59:59.999Z`);

    if (Number.isNaN(newDueAt.getTime()) || newDueAt <= new Date()) {
      setError("The new invitation response deadline must be in the future.");
      return;
    }

    await mutateAssignment(
      `/reviewer-assignments/${assignmentId}/invitation-deadline`,
      {
        invitationResponseDueAt: newDueAt.toISOString(),
      },
    );

    setInvitationDeadlineDates((current) => {
      const next = { ...current };
      delete next[assignmentId];
      return next;
    });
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

  async function withdrawReviewer(assignmentId: string) {
    if (!replacementReason.trim()) {
      setError("Enter a reason before withdrawing the Reviewer assignment.");
      return;
    }

    const confirmed = window.confirm(
      "Withdraw this Reviewer assignment? The Reviewer will immediately lose access to the active assignment.",
    );

    if (!confirmed) return;

    await mutateAssignment(`/reviewer-assignments/${assignmentId}/withdraw`, {
      reason: replacementReason.trim(),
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

  function pendingDeadlineExtension(
    assignment: ReviewRound["assignments"][number],
  ) {
    return assignment.deadlineExtensionRequests.find(
      (request) => request.status === "PENDING",
    );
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
        <h3 className="text-base font-semibold text-stone-950">
          Initial editorial review
        </h3>
        <p className="mt-1 text-sm text-stone-600">
          Start the initial editorial assessment before proceeding to peer
          review.
        </p>
        {error ? (
          <div className="mt-3">
            <ErrorNotice message={error} />
          </div>
        ) : null}
        <Button
          className="mt-4"
          disabled={busy}
          onClick={() => void startInitialReview()}
        >
          <Play size={16} /> Start Initial Editorial Review
        </Button>
      </section>
    );
  }

  if (
    manuscript.status === "UNDER_INITIAL_EDITORIAL_REVIEW" ||
    (manuscript.status === "REVISION_SUBMITTED" &&
      rounds[0]?.status !== "PREPARATION")
  ) {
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
              ? `Round ${round.roundNumber} | ${round.requiredReviewCount} final reviews required`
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
              {reviewers.map((reviewer, index) => (
                <option
                  key={reviewer.id}
                  value={reviewer.id}
                  disabled={!reviewer.available}
                >
                  {index + 1}. {reviewer.name}
                  {reviewer.recommendation.overallScore !== null
                    ? ` | Overall ${reviewer.recommendation.overallScore.toFixed(1)}`
                    : ""}
                  {` | JEL ${reviewer.recommendation.jelMatchScore.toFixed(1)}`}
                  {` | ${reviewer.currentActiveReviews}/${reviewer.maximumActiveReviews} active`}
                  {!reviewer.available ? " | Unavailable" : ""}
                </option>
              ))}
            </select>
          </label>
          {round && round.roundNumber >= 2 ? (
            <Button
              type="button"
              disabled={busy || !reviewerId}
              onClick={addReviewerToSet}
            >
              <UserPlus size={16} /> Add to Reviewer set
            </Button>
          ) : (
            <Button
              type="button"
              disabled={
                busy || !reviewerId || selectedReviewerIds.includes(reviewerId)
              }
              onClick={() => void invite()}
            >
              <Send size={16} /> Invite
            </Button>
          )}
        </div>
      ) : null}
      {round && round.roundNumber >= 2 && selectedReviewerCandidates.length ? (
        <div className="mt-4 space-y-2">
          {selectedReviewerCandidates.map((reviewer) => (
            <div
              key={reviewer.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-stone-200 bg-stone-50 px-4 py-3"
            >
              <div>
                <div className="font-medium text-stone-900">
                  {reviewer.name}
                </div>
                <div className="text-xs text-stone-600">
                  New Reviewer | Selected | {reviewer.currentActiveReviews}/
                  {reviewer.maximumActiveReviews} active
                </div>
              </div>

              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => removeReviewerFromSet(reviewer.id)}
              >
                Remove
              </Button>
            </div>
          ))}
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
                    <td className="px-4 py-3">
                      <div className="font-medium text-stone-900">
                        {assignment.reviewerName}
                      </div>

                      {round.roundNumber >= 2 &&
                      assignment.status === "DRAFT" ? (
                        <label className="mt-1 inline-flex items-center gap-2 text-xs text-stone-600">
                          <input
                            type="checkbox"
                            className="size-4 w-auto"
                            checked={selectedReviewerIds.includes(
                              assignment.reviewerId,
                            )}
                            disabled={busy}
                            onChange={() =>
                              toggleReviewer(assignment.reviewerId)
                            }
                          />
                          Previous Reviewer | Keep
                        </label>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      {formatStatus(assignment.invitationResponse)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge tone={statusTone(assignment.status)}>
                        {formatStatus(assignment.status)}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3">
                      {pendingDeadlineExtension(assignment) ? (
                        <div className="min-w-72 rounded-md border border-amber-200 bg-amber-50 p-3">
                          <p className="font-medium text-stone-900">
                            Deadline extension request
                          </p>

                          <dl className="mt-2 space-y-1 text-xs text-stone-700">
                            <div>
                              <dt className="inline font-medium">
                                Current due date:{" "}
                              </dt>
                              <dd className="inline">
                                {new Date(
                                  pendingDeadlineExtension(assignment)!
                                    .currentDueAt,
                                ).toLocaleDateString()}
                              </dd>
                            </div>

                            <div>
                              <dt className="inline font-medium">
                                Requested due date:{" "}
                              </dt>
                              <dd className="inline">
                                {new Date(
                                  pendingDeadlineExtension(assignment)!
                                    .requestedDueAt,
                                ).toLocaleDateString()}
                              </dd>
                            </div>

                            <div>
                              <dt className="inline font-medium">Reason: </dt>
                              <dd className="inline">
                                {pendingDeadlineExtension(assignment)!.reason}
                              </dd>
                            </div>
                          </dl>

                          <div className="mt-3 flex flex-wrap gap-2">
                            <Button
                              variant="secondary"
                              disabled={busy}
                              onClick={() =>
                                void mutateAssignment(
                                  `/reviewer-assignments/${assignment.id}/deadline-extension/${pendingDeadlineExtension(assignment)!.id}/reject`,
                                  {},
                                )
                              }
                            >
                              Reject
                            </Button>

                            <Button
                              disabled={busy}
                              onClick={() =>
                                void mutateAssignment(
                                  `/reviewer-assignments/${assignment.id}/deadline-extension/${pendingDeadlineExtension(assignment)!.id}/approve`,
                                  {},
                                )
                              }
                            >
                              Approve
                            </Button>
                          </div>
                        </div>
                      ) : assignment.status === "COMPLETED" ? (
                        <Button
                          variant="secondary"
                          disabled={busy || reviewLoadingId === assignment.id}
                          onClick={() =>
                            void openSubmittedReview(assignment.id)
                          }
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
                        <div className="min-w-72 space-y-2">
                          <p className="text-xs font-medium text-amber-700">
                            Invitation response deadline has passed.
                          </p>

                          <input
                            type="date"
                            value={invitationDeadlineDates[assignment.id] ?? ""}
                            min={new Date().toISOString().slice(0, 10)}
                            disabled={busy}
                            onChange={(event) =>
                              setInvitationDeadlineDates((current) => ({
                                ...current,
                                [assignment.id]: event.target.value,
                              }))
                            }
                            className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm"
                            aria-label={`New invitation deadline for ${assignment.reviewerName}`}
                          />

                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="secondary"
                              disabled={
                                busy || !invitationDeadlineDates[assignment.id]
                              }
                              onClick={() =>
                                void extendInvitationDeadline(assignment.id)
                              }
                            >
                              Extend invitation
                            </Button>

                            <Button
                              variant="secondary"
                              disabled={busy}
                              onClick={() => void expire(assignment.id)}
                            >
                              <RefreshCw size={15} /> Expire
                            </Button>
                          </div>
                        </div>
                      ) : assignment.status === "NO_RESPONSE" ? (
                        <div className="min-w-72 space-y-2">
                          <p className="text-xs font-medium text-stone-600">
                            Reviewer did not respond before the invitation
                            deadline.
                          </p>

                          <input
                            type="date"
                            value={invitationDeadlineDates[assignment.id] ?? ""}
                            min={new Date().toISOString().slice(0, 10)}
                            disabled={busy}
                            onChange={(event) =>
                              setInvitationDeadlineDates((current) => ({
                                ...current,
                                [assignment.id]: event.target.value,
                              }))
                            }
                            className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm"
                            aria-label={`New invitation deadline for ${assignment.reviewerName}`}
                          />

                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="secondary"
                              disabled={
                                busy || !invitationDeadlineDates[assignment.id]
                              }
                              onClick={() =>
                                void extendInvitationDeadline(assignment.id)
                              }
                            >
                              Extend invitation
                            </Button>

                            <Button
                              variant="secondary"
                              disabled={busy}
                              onClick={() => void replace(assignment.id)}
                            >
                              <RefreshCw size={15} /> Replace
                            </Button>
                          </div>
                        </div>
                      ) : ["DECLINED", "DRAFT"].includes(assignment.status) ? (
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void replace(assignment.id)}
                        >
                          <RefreshCw size={15} /> Replace
                        </Button>
                      ) : [
                          "INVITATION_PENDING",
                          "INVITATION_SENT",
                          "ACCEPTED",
                          "REVIEW_IN_PROGRESS",
                          "DUE_SOON",
                          "OVERDUE",
                        ].includes(assignment.status) ? (
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void withdrawReviewer(assignment.id)}
                        >
                          Withdraw Reviewer
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTable>
          <label className="mt-3 block text-sm font-medium text-stone-700">
            Replacement / withdrawal reason
            <input
              className="mt-1"
              value={replacementReason}
              onChange={(event) => setReplacementReason(event.target.value)}
            />
          </label>
        </div>
      ) : null}

      {round &&
      round.roundNumber >= 2 &&
      round.status === "REVIEWER_SELECTION" ? (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-5">
          <p className="text-sm text-stone-600">
            {
              round.assignments.filter(
                (assignment) =>
                  assignment.active &&
                  !["DECLINED", "CANCELLED", "COMPLETED"].includes(
                    assignment.status,
                  ),
              ).length
            }{" "}
            active + {selectedReviewerIds.length} selected ={" "}
            {round.assignments.filter(
              (assignment) =>
                assignment.active &&
                !["DECLINED", "CANCELLED", "COMPLETED"].includes(
                  assignment.status,
                ),
            ).length + selectedReviewerIds.length}{" "}
            of {round.requiredReviewCount} required Reviewers
          </p>

          <Button
            type="button"
            disabled={
              busy ||
              round.assignments.filter(
                (assignment) =>
                  assignment.active &&
                  !["DECLINED", "CANCELLED", "COMPLETED"].includes(
                    assignment.status,
                  ),
              ).length +
                selectedReviewerIds.length <
                round.requiredReviewCount
            }
            onClick={() => void confirmReviewerSet()}
          >
            <CheckCircle2 size={16} aria-hidden="true" />
            {busy ? "Confirming..." : "Confirm Reviewer set"}
          </Button>
        </div>
      ) : null}
      {manuscript.status === "REVIEWS_COMPLETED" ? (
        <section className="mt-6 rounded-md border border-stone-200 bg-stone-50 p-5">
          <div>
            <h3 className="text-base font-semibold text-stone-950">
              Handling Editor Recommendation
            </h3>
            <p className="mt-1 text-sm text-stone-600">
              Review the completed peer-review report(s) and submit your
              editorial recommendation to the Managing Editor.
            </p>
          </div>

          <div className="mt-4 grid gap-4">
            <label className="text-sm font-medium text-stone-700">
              Recommendation
              <select
                className="mt-1"
                value={editorialRecommendation}
                disabled={busy}
                onChange={(event) =>
                  setEditorialRecommendation(event.target.value)
                }
              >
                <option value="">Select recommendation</option>
                <option value="ACCEPT">Accept</option>
                <option value="MINOR_REVISION">Minor Revision</option>
                <option value="MAJOR_REVISION">Major Revision</option>
                <option value="RESUBMIT_FOR_REVIEW">
                  Reject and Resubmit for Review
                </option>
                <option value="REJECT">Reject</option>
              </select>
            </label>

            <label className="text-sm font-medium text-stone-700">
              Rationale
              <p className="mb-1 mt-1 text-xs font-normal text-stone-500">
                Summarize the editorial reasoning, taking into account the
                reviewer assessments, the scientific significance of the issues
                raised, and the manuscript's publication potential.
              </p>
              <textarea
                className="mt-1"
                rows={7}
                value={editorialRationale}
                disabled={busy}
                onChange={(event) => setEditorialRationale(event.target.value)}
              />
            </label>
          </div>

          <div className="mt-4">
            <Button
              type="button"
              disabled={
                busy || !editorialRecommendation || !editorialRationale.trim()
              }
              onClick={() => void submitEditorialRecommendation()}
            >
              <Send size={16} />
              {busy ? "Submitting..." : "Submit Recommendation"}
            </Button>
          </div>
        </section>
      ) : null}

      {round?.handlingEditorRecommendedAt ? (
        <section className="mt-6 rounded-md border border-stone-200 bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                Editorial recommendation
              </p>
              <h3 className="mt-1 text-base font-semibold text-stone-950">
                Handling Editor Recommendation
              </h3>
            </div>
            <StatusBadge tone="green">Submitted</StatusBadge>
          </div>

          <dl className="mt-5 grid gap-5">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                Recommendation
              </dt>
              <dd className="mt-1 text-sm font-semibold text-stone-900">
                {formatStatus(round.handlingEditorRecommendation ?? "")}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                Rationale
              </dt>
              <dd className="mt-1 whitespace-pre-wrap text-sm leading-6 text-stone-700">
                {round.handlingEditorRationale?.trim() ||
                  "No rationale recorded."}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                Submitted
              </dt>
              <dd className="mt-1 text-sm text-stone-700">
                {new Date(round.handlingEditorRecommendedAt).toLocaleString()}
              </dd>
            </div>
          </dl>

          <p className="mt-4 border-t border-stone-200 pt-4 text-xs text-stone-500">
            This recommendation has been submitted to the editorial decision
            stage and is read-only.
          </p>
        </section>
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
              ? ` | Submitted ${new Date(report.submittedAt).toLocaleString()}`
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
                <tr
                  key={item.index}
                  className="border-t border-stone-100 align-top"
                >
                  <td className="px-3 py-3 font-medium text-stone-800">
                    {item.index + 1}. {editorialEvaluationCriteria[item.index]}
                  </td>
                  <td className="px-3 py-3">
                    {humanizeReviewRating(item.rating)}
                  </td>
                  <td className="px-3 py-3 whitespace-pre-wrap text-stone-700">
                    {item.comment || "-"}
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

function Timeline({
  manuscript,
  activeRole,
  rounds,
}: {
  manuscript: Manuscript;
  activeRole: string | null;
  rounds: ReviewRound[];
}) {
  const authorHiddenStatuses = new Set([
    "DRAFT",
    "ADMINISTRATIVE_CHECK",
    "AWAITING_EDITOR_ASSIGNMENT",
    "EDITOR_ASSIGNED",
    "REVIEWER_SELECTION",
    "REVIEWERS_INVITED",
  ]);

  const editorInChiefHiddenStatuses = new Set([
    "DRAFT",
    "REVIEWER_SELECTION",
    "REVIEWERS_INVITED",
  ]);

  const handlingEditorHiddenStatuses = new Set(["DRAFT"]);

  const statusEntries = manuscript.statusHistory.filter((entry) => {
    if (activeRole === ROLE_KEYS.managingEditor) {
      return true;
    }

    if (
      activeRole === ROLE_KEYS.registeredUser ||
      activeRole === ROLE_KEYS.author
    ) {
      return !authorHiddenStatuses.has(entry.newStatus);
    }

    if (activeRole === ROLE_KEYS.editorInChief) {
      return !editorInChiefHiddenStatuses.has(entry.newStatus);
    }

    if (activeRole === ROLE_KEYS.handlingEditor) {
      return !handlingEditorHiddenStatuses.has(entry.newStatus);
    }

    return false;
  });

  const detailedEditorialEntries =
    activeRole === ROLE_KEYS.managingEditor
      ? rounds.flatMap((round) => {
          const events: Manuscript["statusHistory"] = [];

          if (round.handlingEditorConfirmedAt) {
            events.push({
              id: `round-${round.id}-he-confirmed`,
              previousStatus: null,
              newStatus: "HANDLING_EDITOR_CONFIRMED",
              reason: `Handling Editor confirmed for review round ${round.roundNumber}.`,
              changedAt: round.handlingEditorConfirmedAt,
            });
          }

          for (const assignment of round.assignments) {
            if (assignment.invitationSentAt) {
              events.push({
                id: `${assignment.id}-invited`,
                previousStatus: null,
                newStatus: "REVIEWER_INVITED",
                reason: `${assignment.reviewerName} was invited for review round ${round.roundNumber}.`,
                changedAt: assignment.invitationSentAt,
              });
            }

            if (assignment.invitationResponseAt) {
              events.push({
                id: `${assignment.id}-response`,
                previousStatus: null,
                newStatus:
                  assignment.invitationResponse === "ACCEPTED"
                    ? "REVIEWER_ACCEPTED_INVITATION"
                    : "REVIEWER_INVITATION_RESPONSE",
                reason: `${assignment.reviewerName}: ${formatStatus(
                  assignment.invitationResponse,
                )}.`,
                changedAt: assignment.invitationResponseAt,
              });
            }

            if (assignment.reviewSubmittedAt) {
              events.push({
                id: `${assignment.id}-review-submitted`,
                previousStatus: null,
                newStatus: "REVIEW_SUBMITTED",
                reason: `${assignment.reviewerName} submitted the final report for review round ${round.roundNumber}.`,
                changedAt: assignment.reviewSubmittedAt,
              });
            }
          }

          if (round.handlingEditorRecommendedAt) {
            events.push({
              id: `round-${round.id}-he-recommendation`,
              previousStatus: null,
              newStatus: "HANDLING_EDITOR_RECOMMENDATION_SUBMITTED",
              reason: `Handling Editor recommended ${formatStatus(
                round.handlingEditorRecommendation ?? "",
              )} for review round ${round.roundNumber}.`,
              changedAt: round.handlingEditorRecommendedAt,
            });
          }

          return events;
        })
      : [];

  const entries = [...statusEntries, ...detailedEditorialEntries].sort(
    (a, b) => new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime(),
  );

  function visibleReason(status: string, originalReason: string | null) {
    if (activeRole === ROLE_KEYS.managingEditor) {
      return originalReason ?? "Workflow status updated";
    }

    switch (status) {
      case "SUBMITTED":
        return "The manuscript was submitted successfully.";
      case "UNDER_INITIAL_EDITORIAL_REVIEW":
        return "The manuscript is under initial editorial review.";
      case "RETURNED_FOR_TECHNICAL_CORRECTIONS":
        return "Technical corrections were requested from the Author.";
      case "DESK_REJECTED":
        return "The manuscript was desk rejected.";
      case "EDITOR_ASSIGNED":
        return "The manuscript was assigned for editorial handling.";
      case "REVIEWER_SELECTION":
        return "Reviewer selection is in progress.";
      case "REVIEWERS_INVITED":
        return "Peer review arrangements are in progress.";
      case "UNDER_REVIEW":
        return "The manuscript is under peer review.";
      case "REVIEWS_COMPLETED":
        return "The required peer reviews have been completed.";
      case "AWAITING_EDITORIAL_DECISION":
        return "The manuscript is awaiting an editorial decision.";
      case "REVISION_SUBMITTED":
        return "A revised manuscript was submitted.";
      case "MAJOR_REVISION":
      case "MAJOR_REVISION_REQUESTED":
        return "Major revision was requested.";
      case "MINOR_REVISION":
      case "MINOR_REVISION_REQUESTED":
        return "Minor revision was requested.";
      case "ACCEPTED":
        return "The manuscript was accepted.";
      case "REJECTED":
        return "The manuscript was rejected.";
      default:
        return "Workflow status updated.";
    }
  }

  if (!entries.length) {
    return null;
  }

  return (
    <section>
      <h3 className="text-base font-semibold text-stone-950">
        Status timeline
      </h3>

      {activeRole === ROLE_KEYS.managingEditor ? (
        <p className="mt-1 text-sm text-stone-600">
          Complete editorial and peer-review activity for this manuscript.
        </p>
      ) : null}

      <ol className="mt-3 border-l border-stone-300 pl-5">
        {entries.map((entry) => (
          <li key={entry.id} className="relative pb-5 text-sm">
            <span className="absolute -left-[25px] top-1 size-2 rounded-full bg-moss" />

            <p className="font-medium text-stone-900">
              {formatStatus(entry.newStatus)}
            </p>

            <p className="text-stone-600">
              {visibleReason(entry.newStatus, entry.reason)}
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
