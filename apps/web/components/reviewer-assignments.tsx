"use client";

import { ArrowLeft, Download, Save, Send } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, StatusBadge } from "@jms/ui";
import { PERMISSIONS } from "@jms/shared";
import { AppShell, DataTable } from "./app-shell";
import {
  ErrorNotice,
  formatStatus,
  parseResponse,
  statusTone,
} from "./workflow-queue";
import { useAuth } from "../lib/auth";

type ReviewerAssignment = {
  id: string;
  assignmentId: string;
  manuscriptId: string;
  versionId: string;
  invitationResponse: string;
  invitationSentAt: string | null;
  invitationResponseDueAt: string | null;
  invitationResponseAt: string | null;
  reviewDueAt: string | null;
  reviewSubmittedAt: string | null;
  sourceReviewerAssignmentId: string | null;
  createdAt: string;
  cancelledAt: string | null;
  confidentialityAgreementAccepted: boolean;
  status: string;
  manuscript: {
    id: string;
    manuscriptId: string;
    title: string;
    abstract: string;
    status: string;
    articleType: {
      name: string;
    };
    keywords: Array<{
      keyword: {
        value: string;
      };
    }>;
    jelCodes: Array<{
      jelCode: {
        code: string;
        label: string;
      };
    }>;
  };
  version: {
    id: string;
    versionId: string;
    versionNumber: number;
    titleSnapshot: string;
    abstractSnapshot: string;
  };
  reviewRound: { id: string; roundNumber: number; status: string } | null;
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
};

type ManuscriptFile = {
  id: string;
  downloadName: string;
  category: string;
  sizeBytes: number;
};

type ReviewReport = {
  id: string;
  recommendation: string;
  overallAssessment: string | null;
  originalityAssessment: string | null;
  methodologyAssessment: string | null;
  literatureReviewAssessment: string | null;
  clarityStructureAssessment: string | null;
  academicContributionAssessment: string | null;
  ethicsConcerns: string | null;
  confidentialCommentsToEditor: string | null;
  commentsToAuthors: string;
  conflictOfInterestDeclaration: string | null;
  annotatedFileId: string | null;
  draft: boolean;
  lockedAt: string | null;
};

export function ReviewerAssignmentList() {
  const { accessToken, authFetch } = useAuth();
  const [assignments, setAssignments] = useState<ReviewerAssignment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!accessToken) return;
    authFetch("/reviewer-assignments")
      .then(parseResponse<ReviewerAssignment[]>)
      .then(setAssignments)
      .catch((reason) =>
        setError(
          reason instanceof Error
            ? reason.message
            : "Unable to load assignments.",
        ),
      )
      .finally(() => setLoading(false));
  }, [accessToken, authFetch]);

  return (
    <AppShell
      title="Reviewer assignments"
      crumb="Reviewer"
      requiredPermission={PERMISSIONS.reviewsRead}
    >
      {error ? <ErrorNotice message={error} /> : null}
      <DataTable>
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs uppercase text-stone-500">
            <tr>
              <th className="px-4 py-3">Assignment</th>
              <th className="px-4 py-3">Manuscript</th>
              <th className="px-4 py-3">Response</th>
              <th className="px-4 py-3">Due</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={6}>
                  Loading assignments...
                </td>
              </tr>
            ) : assignments.length ? (
              assignments.map((assignment) => (
                <tr key={assignment.id} className="border-t border-stone-100">
                  <td className="px-4 py-3 font-semibold text-moss">
                    <Link href={`/reviewer/assignments/${assignment.id}`}>
                      {assignment.assignmentId}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/reviewer/assignments/${assignment.id}`}>
                      {assignment.manuscript.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    {formatStatus(assignment.invitationResponse)}
                  </td>
                  <td className="px-4 py-3 text-stone-600">
                    {assignment.reviewDueAt
                      ? new Date(assignment.reviewDueAt).toLocaleDateString()
                      : "Not set"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={statusTone(assignment.status)}>
                      {formatStatus(assignment.status)}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/reviewer/assignments/${assignment.id}`}
                      className="inline-flex items-center rounded-md border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800 shadow-sm transition hover:bg-stone-50 focus:outline-none focus:ring-2 focus:ring-moss/30"
                      aria-label={`${reviewerAssignmentActionLabel(assignment)} ${assignment.assignmentId}`}
                    >
                      {reviewerAssignmentActionLabel(assignment)}
                    </Link>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={6}>
                  No Reviewer assignments are available.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </DataTable>
    </AppShell>
  );
}

function reviewerAssignmentActionLabel(assignment: ReviewerAssignment) {
  if (assignment.invitationResponse === "DECLINED") {
    return "View invitation";
  }

  if (
    ["INVITATION_PENDING", "INVITATION_SENT"].includes(assignment.status) &&
    assignment.invitationResponse !== "ACCEPTED"
  ) {
    return "Respond to invitation";
  }

  if (assignment.invitationResponse === "ACCEPTED") {
    if (
      ["REVIEW_COMPLETED", "COMPLETED", "SUBMITTED"].includes(assignment.status)
    ) {
      return "View submitted review";
    }

    return "Open review";
  }

  return "Open assignment";
}

export function ReviewerAssignmentDetail({
  assignmentId,
}: {
  assignmentId: string;
}) {
  const { accessToken, authFetch } = useAuth();
  const [assignment, setAssignment] = useState<ReviewerAssignment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const assignments = await parseResponse<ReviewerAssignment[]>(
        await authFetch("/reviewer-assignments"),
      );
      const match = assignments.find((item) => item.id === assignmentId);
      if (!match) throw new Error("Reviewer assignment not found.");
      setAssignment(match);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to load assignment.",
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken, assignmentId, authFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const accepted = assignment?.invitationResponse === "ACCEPTED";
  return (
    <AppShell
      title={assignment?.assignmentId ?? "Reviewer assignment"}
      crumb="Reviewer"
      requiredPermission={PERMISSIONS.reviewsRead}
    >
      {error ? <ErrorNotice message={error} /> : null}
      {loading ? (
        <p className="text-sm text-stone-600">Loading assignment...</p>
      ) : assignment ? (
        <div className="grid gap-6">
          <nav aria-label="Breadcrumb">
            <Link
              href="/reviewer/assignments"
              className="inline-flex w-fit items-center gap-2 text-sm font-medium text-moss hover:underline"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Back to Reviewer assignments
            </Link>
          </nav>
          <header className="border-b border-stone-200 pb-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="mt-1 text-2xl font-semibold text-stone-950">
                  {assignment.manuscript.title}
                </h2>
              </div>
              <StatusBadge tone={statusTone(assignment.status)}>
                {formatStatus(assignment.status)}
              </StatusBadge>
            </div>
          </header>
          <section className="rounded-md border border-stone-200 bg-white p-5">
            <h3 className="text-base font-semibold text-stone-950">
              Manuscript overview
            </h3>

            <dl className="mt-4 grid gap-5 md:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Title
                </dt>
                <dd className="mt-1 text-sm text-stone-900">
                  {assignment.version.titleSnapshot ||
                    assignment.manuscript.title}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Article type
                </dt>
                <dd className="mt-1 text-sm text-stone-900">
                  {assignment.manuscript.articleType.name}
                </dd>
              </div>

              <div className="md:col-span-2">
                <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Abstract
                </dt>
                <dd className="mt-1 whitespace-pre-line text-sm leading-6 text-stone-700">
                  {assignment.version.abstractSnapshot ||
                    assignment.manuscript.abstract}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Keywords
                </dt>
                <dd className="mt-1 text-sm text-stone-900">
                  {assignment.manuscript.keywords.length
                    ? assignment.manuscript.keywords
                        .map((entry) => entry.keyword.value)
                        .join(", ")
                    : "Not provided"}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  JEL classifications
                </dt>
                <dd className="mt-1 text-sm text-stone-900">
                  {assignment.manuscript.jelCodes.length
                    ? assignment.manuscript.jelCodes
                        .map(
                          (entry) =>
                            `${entry.jelCode.code} | ${entry.jelCode.label}`,
                        )
                        .join("; ")
                    : "Not provided"}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Review round
                </dt>
                <dd className="mt-1 text-sm text-stone-900">
                  Round {assignment.reviewRound?.roundNumber ?? 1}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Review due date
                </dt>
                <dd className="mt-1 text-sm text-stone-900">
                  {assignment.reviewDueAt
                    ? new Date(assignment.reviewDueAt).toLocaleDateString()
                    : "Not set"}
                </dd>
              </div>
            </dl>
          </section>
          <AssignmentTimeline assignment={assignment} />
          {!accepted &&
          ["INVITATION_PENDING", "INVITATION_SENT"].includes(
            assignment.status,
          ) ? (
            <InvitationResponse assignment={assignment} reload={load} />
          ) : null}
          {accepted ? <AnonymousFiles assignment={assignment} /> : null}
          {accepted ? (
            <ReviewForm assignment={assignment} reload={load} />
          ) : null}
          {assignment.invitationResponse === "DECLINED" ? (
            <p className="border border-stone-200 bg-white p-4 text-sm text-stone-700">
              This invitation was declined and is no longer editable.
            </p>
          ) : null}
        </div>
      ) : null}
    </AppShell>
  );
}

function AssignmentTimeline({
  assignment,
}: {
  assignment: ReviewerAssignment;
}) {
  const events: Array<{
    key: string;
    label: string;
    description: string;
    date: string;
  }> = [];

  const isContinuedReview = Boolean(assignment.sourceReviewerAssignmentId);

  if (isContinuedReview) {
    events.push({
      key: "re-review-assigned",
      label: "Re-review assigned",
      description:
        "A revised manuscript was assigned to you for continued peer review.",
      date: assignment.createdAt,
    });
  } else if (assignment.invitationSentAt) {
    events.push({
      key: "invitation-received",
      label: "Invitation received",
      description: "You were invited to review this manuscript.",
      date: assignment.invitationSentAt,
    });
  }

  if (
    !isContinuedReview &&
    assignment.invitationResponseAt &&
    assignment.invitationResponse === "ACCEPTED"
  ) {
    events.push({
      key: "invitation-accepted",
      label: "Invitation accepted",
      description: "You accepted the review assignment.",
      date: assignment.invitationResponseAt,
    });
  }

  if (
    !isContinuedReview &&
    assignment.invitationResponseAt &&
    assignment.invitationResponse === "DECLINED"
  ) {
    events.push({
      key: "invitation-declined",
      label: "Invitation declined",
      description: "You declined the review assignment.",
      date: assignment.invitationResponseAt,
    });
  }

  if (
    !isContinuedReview &&
    assignment.invitationResponse === "ACCEPTED" &&
    ["ACCEPTED", "REVIEW_IN_PROGRESS", "COMPLETED"].includes(
      assignment.status,
    ) &&
    assignment.invitationResponseAt
  ) {
    events.push({
      key: "review-in-progress",
      label: "Review in progress",
      description: "Your peer review is in progress.",
      date: assignment.invitationResponseAt,
    });
  }

  if (assignment.reviewSubmittedAt) {
    events.push({
      key: "review-submitted",
      label: "Review submitted",
      description: "Your review was submitted successfully.",
      date: assignment.reviewSubmittedAt,
    });
  }

  if (assignment.cancelledAt) {
    events.push({
      key: "assignment-closed",
      label: "Assignment closed",
      description: "This review assignment is no longer active.",
      date: assignment.cancelledAt,
    });
  }

  events.sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );

  if (!events.length) {
    return null;
  }

  return (
    <section className="rounded-md border border-stone-200 bg-white p-5">
      <h3 className="text-base font-semibold text-stone-950">
        Assignment timeline
      </h3>
      <p className="mt-1 text-sm text-stone-600">
        Progress for your review assignment only.
      </p>

      <ol className="mt-4 border-l border-stone-300 pl-5">
        {events.map((event) => (
          <li key={event.key} className="relative pb-5 text-sm last:pb-0">
            <span className="absolute -left-[25px] top-1 size-2 rounded-full bg-moss" />
            <p className="font-medium text-stone-900">{event.label}</p>
            <p className="text-stone-600">{event.description}</p>
            <time className="text-xs text-stone-500">
              {new Date(event.date).toLocaleString()}
            </time>
          </li>
        ))}
      </ol>
    </section>
  );
}

function InvitationResponse({
  assignment,
  reload,
}: {
  assignment: ReviewerAssignment;
  reload: () => Promise<void>;
}) {
  const { authFetch } = useAuth();
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [hasConflict, setHasConflict] = useState<"YES" | "NO" | "">("");
  const [conflictDisclosure, setConflictDisclosure] = useState("");
  const [declineReason, setDeclineReason] = useState("");
  const [declineExplanation, setDeclineExplanation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const declarationText =
    "I confirm that I have read, understood, and agree to the conflict-of-interest, independence, and confidentiality conditions stated above.";

  async function respond(response: "ACCEPTED" | "DECLINED") {
    setBusy(true);
    setError(null);
    try {
      const declineDetail =
        response === "DECLINED"
          ? [declineReason, conflictDisclosure || declineExplanation]
              .filter(Boolean)
              .join(": ")
          : undefined;
      await parseResponse(
        await authFetch(`/reviewer-assignments/${assignment.id}/respond`, {
          method: "PATCH",
          body: JSON.stringify({
            response,
            conflictOfInterestDeclaration:
              hasConflict === "YES"
                ? `Conflict disclosed: ${conflictDisclosure.trim()}`
                : declarationText,
            confidentialityAgreementAccepted:
              response === "ACCEPTED" && declarationAccepted,
            declineReason: declineDetail,
          }),
        }),
      );
      await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Response failed.");
    } finally {
      setBusy(false);
    }
  }

  const canAccept = !busy && declarationAccepted && hasConflict === "NO";
  const canDecline =
    !busy &&
    Boolean(declineReason) &&
    (hasConflict !== "YES" || Boolean(conflictDisclosure.trim())) &&
    (declineReason !== "OTHER" || Boolean(declineExplanation.trim()));

  return (
    <section className="border-y border-stone-200 bg-white py-5">
      <h3 className="text-base font-semibold text-stone-950">
        Conflict of Interest and Confidentiality Declaration
      </h3>
      <p className="mt-2 text-sm text-stone-600">
        Before accepting this assignment, review the conditions below. If you
        are uncertain whether a circumstance represents a conflict, disclose it
        to the Editorial Office.
      </p>
      {error ? (
        <div className="mt-3">
          <ErrorNotice message={error} />
        </div>
      ) : null}

      <div className="mt-4 rounded-md border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">
        <p className="font-medium text-stone-900">
          By confirming, you declare that:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            no personal, professional, institutional, supervisory, financial,
            academic, commercial, or legal relationship compromises your
            impartiality;
          </li>
          <li>
            you have not previously advised on this manuscript in a way that
            compromises independence;
          </li>
          <li>
            you are not aware of any other actual, potential, or perceived
            conflict;
          </li>
          <li>
            you will keep the manuscript, supplementary files, and editorial
            correspondence confidential;
          </li>
          <li>
            you will not contact the authors directly or share, reproduce,
            distribute, or use unpublished material without authorization;
          </li>
          <li>
            you will not upload manuscript content, data, tables, figures,
            supplementary material, or confidential review comments to public or
            external generative-AI tools;
          </li>
          <li>
            you will securely handle and dispose of downloaded confidential
            material, and confidentiality continues after completion of the
            review.
          </li>
        </ul>

        <label className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-stone-800">
          <input
            className="size-4 w-auto shrink-0"
            type="checkbox"
            checked={declarationAccepted}
            onChange={(event) => setDeclarationAccepted(event.target.checked)}
          />
          <span>I confirm and agree</span>
        </label>
      </div>

      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-stone-800">
          Do you have any actual, potential, or perceived conflict of interest
          to disclose?
        </legend>
        <div className="mt-2 flex gap-5 text-sm text-stone-700">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="reviewer-conflict"
              checked={hasConflict === "NO"}
              onChange={() => setHasConflict("NO")}
            />
            No
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="reviewer-conflict"
              checked={hasConflict === "YES"}
              onChange={() => setHasConflict("YES")}
            />
            Yes
          </label>
        </div>
      </fieldset>

      {hasConflict === "YES" ? (
        <label className="mt-4 block text-sm font-medium text-stone-700">
          Describe the actual, potential, or perceived conflict of interest
          <textarea
            className="mt-1"
            rows={4}
            value={conflictDisclosure}
            onChange={(event) => setConflictDisclosure(event.target.value)}
          />
        </label>
      ) : null}

      <div className="mt-5 rounded-md border border-stone-200 p-4">
        <h4 className="text-sm font-semibold text-stone-900">
          Decline assignment
        </h4>
        <label className="mt-3 block text-sm font-medium text-stone-700">
          Reason
          <select
            className="mt-1"
            value={declineReason}
            onChange={(event) => setDeclineReason(event.target.value)}
          >
            <option value="">Select a reason</option>
            <option value="CONFLICT_OF_INTEREST">Conflict of interest</option>
            <option value="INSUFFICIENT_EXPERTISE">
              Insufficient expertise
            </option>
            <option value="UNABLE_TO_MEET_DEADLINE">
              Unable to meet deadline
            </option>
            <option value="WORKLOAD_AVAILABILITY">
              Workload / availability
            </option>
            <option value="OTHER">Other</option>
          </select>
        </label>
        {declineReason ? (
          <label className="mt-3 block text-sm font-medium text-stone-700">
            {declineReason === "OTHER"
              ? "Explanation"
              : "Additional explanation (optional)"}
            <textarea
              className="mt-1"
              rows={3}
              value={declineExplanation}
              onChange={(event) => setDeclineExplanation(event.target.value)}
            />
          </label>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button disabled={!canAccept} onClick={() => void respond("ACCEPTED")}>
          Accept review assignment
        </Button>
        <Button
          variant="secondary"
          disabled={!canDecline}
          onClick={() => void respond("DECLINED")}
        >
          Decline review assignment
        </Button>
      </div>
      {hasConflict === "YES" ? (
        <p className="mt-2 text-xs text-amber-700">
          An assignment with a disclosed conflict cannot be accepted. Please
          decline the invitation so the Editorial Office can arrange a
          replacement Reviewer.
        </p>
      ) : null}
    </section>
  );
}

function AnonymousFiles({ assignment }: { assignment: ReviewerAssignment }) {
  const { authFetch } = useAuth();
  const [files, setFiles] = useState<ManuscriptFile[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authFetch(`/files/manuscript/${assignment.manuscript.id}`)
      .then(parseResponse<ManuscriptFile[]>)
      .then(setFiles)
      .catch((reason) =>
        setError(
          reason instanceof Error ? reason.message : "Unable to load files.",
        ),
      );
  }, [assignment.manuscript.id, authFetch]);

  async function download(file: ManuscriptFile) {
    try {
      const { url } = await parseResponse<{ url: string }>(
        await authFetch(`/files/${file.id}/signed-url`),
      );
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Download failed.");
    }
  }

  return (
    <section>
      <h3 className="text-base font-semibold text-stone-950">
        Anonymous review files
      </h3>
      {error ? (
        <div className="mt-3">
          <ErrorNotice message={error} />
        </div>
      ) : null}
      <ul className="mt-3 divide-y divide-stone-200 border-y border-stone-200 bg-white">
        {files.map((file) => (
          <li
            key={file.id}
            className="flex items-center justify-between gap-3 py-3 text-sm"
          >
            <div>
              <p className="font-medium text-stone-900">{file.downloadName}</p>
              <p className="text-stone-500">
                {formatStatus(file.category)} |{" "}
                {Math.ceil(file.sizeBytes / 1024)} KB
              </p>
            </div>
            <Button variant="secondary" onClick={() => void download(file)}>
              <Download size={15} /> Download
            </Button>
          </li>
        ))}
        {!files.length ? (
          <li className="py-4 text-sm text-stone-600">
            No approved anonymous files are available.
          </li>
        ) : null}
      </ul>
    </section>
  );
}

type Rating = "EXCELLENT" | "GOOD" | "ADEQUATE" | "WEAK" | "NA";

type CriterionState = {
  rating: Rating | "";
  comment: string;
};

const evaluationCriteria = [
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

const ratingLabels: Array<{ value: Rating; label: string }> = [
  { value: "EXCELLENT", label: "Excellent" },
  { value: "GOOD", label: "Good" },
  { value: "ADEQUATE", label: "Adequate" },
  { value: "WEAK", label: "Weak" },
  { value: "NA", label: "N/A" },
];

const assessmentGroups = {
  originalityAssessment: [0, 1, 2],
  literatureReviewAssessment: [3, 4],
  methodologyAssessment: [5, 6, 7, 8],
  clarityStructureAssessment: [9, 13, 14, 15],
  academicContributionAssessment: [10, 11],
  ethicsConcerns: [12, 16],
} as const;

function emptyCriteria(): CriterionState[] {
  return evaluationCriteria.map(() => ({ rating: "", comment: "" }));
}

function serializeCriteria(
  criteria: CriterionState[],
  indexes: readonly number[],
) {
  return JSON.stringify(
    indexes.map((index) => ({
      index,
      rating: criteria[index]?.rating ?? "",
      comment: criteria[index]?.comment ?? "",
    })),
  );
}

function hydrateCriteria(report: ReviewReport): CriterionState[] {
  const next = emptyCriteria();
  for (const [field, indexes] of Object.entries(assessmentGroups) as Array<
    [keyof typeof assessmentGroups, readonly number[]]
  >) {
    const raw = report[field];
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as Array<{
        index: number;
        rating: Rating;
        comment?: string;
      }>;
      for (const item of parsed) {
        if (!indexes.includes(item.index) || !next[item.index]) continue;
        next[item.index] = {
          rating: item.rating ?? "",
          comment: item.comment ?? "",
        };
      }
    } catch {
      // Legacy free-text assessments remain readable in the stored report but
      // cannot be projected into the new structured matrix automatically.
    }
  }
  return next;
}

function splitAuthorComments(value: string) {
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

function combineAuthorComments(
  major: string,
  minor: string,
  rationale: string,
) {
  return [
    `[MAJOR COMMENTS]\n${major.trim()}`,
    `[MINOR COMMENTS]\n${minor.trim()}`,
    `[RECOMMENDATION RATIONALE]\n${rationale.trim()}`,
  ].join("\n\n");
}

function ReviewerWithdrawal({
  assignment,
}: {
  assignment: ReviewerAssignment;
}) {
  const { authFetch } = useAuth();

  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = Boolean(reason) && Boolean(comment.trim()) && !busy;

  async function withdrawReview() {
    if (!reason) {
      setError("Select a reason for withdrawing from the review.");
      return;
    }

    if (!comment.trim()) {
      setError("Provide an explanation for the withdrawal.");
      return;
    }

    setBusy(true);
    setError(null);

    try {
      await parseResponse(
        await authFetch(
          `/reviewer-assignments/${assignment.id}/reviewer-withdraw`,
          {
            method: "PATCH",
            body: JSON.stringify({
              reason,
              comment: comment.trim(),
            }),
          },
        ),
      );

      window.location.assign("/reviewer/assignments");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "The review assignment could not be withdrawn.",
      );
      setBusy(false);
    }
  }

  function closeModal() {
    if (busy) return;

    setOpen(false);
    setReason("");
    setComment("");
    setError(null);
  }

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className="rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Withdraw from review
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reviewer-withdrawal-title"
        >
          <div className="w-full max-w-xl rounded-lg border border-stone-200 bg-white p-6 shadow-xl">
            <h2
              id="reviewer-withdrawal-title"
              className="text-xl font-semibold text-stone-950"
            >
              Withdraw from review
            </h2>

            <p className="mt-2 text-sm leading-6 text-stone-600">
              You previously accepted this review assignment. Withdrawing will
              end your participation in this review and notify the Handling
              Editor. This action cannot be reversed by the Reviewer.
            </p>

            <div className="mt-5">
              <label
                htmlFor="review-withdrawal-reason"
                className="text-sm font-semibold text-stone-900"
              >
                Reason for withdrawal
              </label>

              <select
                id="review-withdrawal-reason"
                value={reason}
                disabled={busy}
                onChange={(event) => setReason(event.target.value)}
                className="mt-2 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
              >
                <option value="">Select a reason</option>
                <option value="CONFLICT_OF_INTEREST">
                  Conflict of interest identified
                </option>
                <option value="TIME_CONSTRAINTS">
                  Time constraints or workload
                </option>
                <option value="OUTSIDE_EXPERTISE">
                  Manuscript is outside my expertise
                </option>
                <option value="PERSONAL_CIRCUMSTANCES">
                  Personal circumstances
                </option>
                <option value="UNABLE_TO_MEET_DEADLINE">
                  Unable to meet the review deadline
                </option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            <div className="mt-5">
              <label
                htmlFor="review-withdrawal-comment"
                className="text-sm font-semibold text-stone-900"
              >
                Explanation
              </label>

              <p className="mt-1 text-xs leading-5 text-stone-500">
                Please provide a brief explanation for the Handling Editor.
              </p>

              <textarea
                id="review-withdrawal-comment"
                value={comment}
                disabled={busy}
                rows={5}
                maxLength={2000}
                onChange={(event) => setComment(event.target.value)}
                placeholder="Explain why you are unable to continue with this review."
                className="mt-2 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
              />

              <div className="mt-1 text-right text-xs text-stone-500">
                {comment.length}/2000
              </div>
            </div>

            {error ? (
              <div className="mt-4">
                <ErrorNotice message={error} />
              </div>
            ) : null}

            <div className="mt-6 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">
              Any review draft already saved will remain in the system for
              editorial audit purposes, but you will no longer be able to edit
              or submit the review.
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={closeModal}
                className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Keep review assignment
              </button>

              <button
                type="button"
                disabled={!canSubmit}
                onClick={() => void withdrawReview()}
                className="rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "Withdrawing..." : "Confirm withdrawal"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
function ReviewForm({
  assignment,
  reload,
}: {
  assignment: ReviewerAssignment;
  reload: () => Promise<void>;
}) {
  const { authFetch } = useAuth();
  const [report, setReport] = useState<Partial<ReviewReport>>({
    recommendation: "",
  });
  const [criteria, setCriteria] = useState<CriterionState[]>(emptyCriteria);
  const [majorComments, setMajorComments] = useState("");
  const [minorComments, setMinorComments] = useState("");
  const [recommendationRationale, setRecommendationRationale] = useState("");
  const [preliminaryConfirmed, setPreliminaryConfirmed] = useState(false);
  const [completionConfirmed, setCompletionConfirmed] = useState(false);
  const [annotatedFileId, setAnnotatedFileId] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [extensionOpen, setExtensionOpen] = useState(false);
  const [requestedDueDate, setRequestedDueDate] = useState("");
  const [extensionReason, setExtensionReason] = useState("");
  const [extensionBusy, setExtensionBusy] = useState(false);

  useEffect(() => {
    authFetch(`/review-reports/assignment/${assignment.id}`)
      .then(parseResponse<{ reviewReports: ReviewReport[] }>)
      .then((payload) => {
        const saved = payload.reviewReports[0];
        if (!saved) return;
        setReport(saved);
        setCriteria(hydrateCriteria(saved));
        const comments = splitAuthorComments(saved.commentsToAuthors ?? "");
        setMajorComments(comments.major);
        setMinorComments(comments.minor);
        setRecommendationRationale(comments.rationale);
        setAnnotatedFileId(saved.annotatedFileId ?? undefined);
        if (saved.lockedAt) {
          setPreliminaryConfirmed(true);
          setCompletionConfirmed(true);
        }
      })
      .catch((reason) =>
        setError(
          reason instanceof Error ? reason.message : "Unable to load report.",
        ),
      );
  }, [assignment.id, authFetch]);

  const locked = Boolean(report.lockedAt);

  function updateCriterion(index: number, patch: Partial<CriterionState>) {
    setCriteria((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );
  }

  function validateFinal() {
    const missingRatings = criteria
      .map((item, index) => (!item.rating ? index + 1 : null))
      .filter(Boolean);
    if (!preliminaryConfirmed)
      return "Confirm the preliminary reviewer declarations.";
    if (missingRatings.length)
      return `Rate all evaluation criteria. Missing: ${missingRatings.join(", ")}.`;
    const weakWithoutComment = criteria
      .map((item, index) =>
        item.rating === "WEAK" && !item.comment.trim() ? index + 1 : null,
      )
      .filter(Boolean);
    if (weakWithoutComment.length)
      return `Add comments for Weak ratings: ${weakWithoutComment.join(", ")}.`;
    if (!String(report.overallAssessment ?? "").trim())
      return "Complete the Overall Assessment.";
    if (!majorComments.trim()) return "Complete the Major Comments section.";
    if (!report.recommendation) return "Select an Editorial Recommendation.";
    if (!recommendationRationale.trim())
      return "Provide the rationale for the recommendation.";
    if (!completionConfirmed)
      return "Confirm the Review Completion declaration.";
    return null;
  }

  async function save(draft: boolean) {
    const validationError = draft ? null : validateFinal();
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!draft) {
      const confirmed = window.confirm(
        "You are about to submit your final review. After submission, the review will become read-only unless reopened by an authorized editor. Do you want to continue?",
      );
      if (!confirmed) return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const structuredAssessments = Object.fromEntries(
        Object.entries(assessmentGroups).map(([field, indexes]) => [
          field,
          serializeCriteria(criteria, indexes),
        ]),
      );
      const saved = await parseResponse<ReviewReport>(
        await authFetch("/review-reports", {
          method: "POST",
          body: JSON.stringify({
            assignmentId: assignment.id,
            recommendation:
              typeof report.recommendation === "string" &&
              report.recommendation.trim().length > 0
                ? report.recommendation
                : undefined,
            overallAssessment: report.overallAssessment ?? undefined,
            ...structuredAssessments,
            confidentialCommentsToEditor:
              report.confidentialCommentsToEditor ?? undefined,
            annotatedFileId,
            commentsToAuthors: combineAuthorComments(
              majorComments,
              minorComments,
              recommendationRationale,
            ),
            conflictOfInterestDeclaration:
              "Reviewer declarations confirmed through the authenticated JEA review workflow.",
            draft,
            answers: [],
          }),
        }),
      );
      setReport(saved);
      setMessage(
        draft ? "Review draft saved." : "Final review submitted and locked.",
      );
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Review could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function requestDeadlineExtension() {
    if (!requestedDueDate) {
      setError("Select the requested new due date.");
      return;
    }

    if (!extensionReason.trim()) {
      setError("Provide a reason for the deadline extension request.");
      return;
    }

    setExtensionBusy(true);
    setError(null);
    setMessage(null);

    try {
      await parseResponse(
        await authFetch(
          `/reviewer-assignments/${assignment.id}/deadline-extension`,
          {
            method: "POST",
            body: JSON.stringify({
              requestedDueAt: requestedDueDate,
              reason: extensionReason.trim(),
            }),
          },
        ),
      );

      setExtensionOpen(false);
      setRequestedDueDate("");
      setExtensionReason("");
      setMessage(
        "Deadline extension request submitted to the Handling Editor.",
      );
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Deadline extension request could not be submitted.",
      );
    } finally {
      setExtensionBusy(false);
    }
  }
  async function uploadAnnotation(file: File) {
    setBusy(true);
    setError(null);
    try {
      const checksum = await sha256(file);
      const initiated = await parseResponse<{
        file: { id: string };
        uploadUrl: string;
        headers: Record<string, string>;
      }>(
        await authFetch(
          `/files/reviewer-assignment/${assignment.id}/initiate-upload`,
          {
            method: "POST",
            body: JSON.stringify({
              filename: file.name,
              mimeType: file.type || "application/octet-stream",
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
      if (!uploaded.ok) throw new Error("Annotated file upload failed.");
      await parseResponse(
        await authFetch(`/files/${initiated.file.id}/finalize-upload`, {
          method: "POST",
          body: JSON.stringify({
            checksum,
            metadataSanitizationConfirmed: true,
          }),
        }),
      );
      setAnnotatedFileId(initiated.file.id);
      setMessage("Anonymous annotated file uploaded.");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Attachment upload failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="border-y border-stone-200 bg-white py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-stone-950">
            Manuscript Review Form
          </h3>
          <p className="mt-1 text-sm text-stone-500">
            Round {assignment.reviewRound?.roundNumber ?? 1} &middot; Due{" "}
            {assignment.reviewDueAt
              ? new Date(assignment.reviewDueAt).toLocaleDateString()
              : "not set"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!locked &&
          assignment.reviewDueAt &&
          !assignment.deadlineExtensionRequests.some(
            (request) => request.status === "PENDING",
          ) &&
          new Date() <=
            new Date(
              new Date(assignment.reviewDueAt).setHours(23, 59, 59, 999),
            ) ? (
            <Button
              variant="secondary"
              disabled={extensionBusy}
              onClick={() => setExtensionOpen((current) => !current)}
            >
              Request deadline extension
            </Button>
          ) : null}

          {assignment.deadlineExtensionRequests.some(
            (request) => request.status === "PENDING",
          ) ? (
            <StatusBadge tone="yellow">Extension request pending</StatusBadge>
          ) : null}

          {locked ? (
            <StatusBadge tone="green">Submitted</StatusBadge>
          ) : (
            <StatusBadge tone="yellow">Draft</StatusBadge>
          )}
        </div>
      </div>

      {extensionOpen ? (
        <section className="mt-4 rounded-md border border-stone-200 bg-stone-50 p-4">
          <h4 className="font-semibold text-stone-900">
            Request deadline extension
          </h4>

          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-medium text-stone-700">
              Current due date
              <input
                className="mt-1"
                type="text"
                readOnly
                value={
                  assignment.reviewDueAt
                    ? new Date(assignment.reviewDueAt).toLocaleDateString()
                    : "Not set"
                }
              />
            </label>

            <label className="block text-sm font-medium text-stone-700">
              Requested new due date
              <input
                className="mt-1"
                type="date"
                value={requestedDueDate}
                min={
                  assignment.reviewDueAt
                    ? new Date(
                        new Date(assignment.reviewDueAt).getTime() + 86_400_000,
                      )
                        .toISOString()
                        .slice(0, 10)
                    : undefined
                }
                onChange={(event) => setRequestedDueDate(event.target.value)}
              />
            </label>
          </div>

          <label className="mt-4 block text-sm font-medium text-stone-700">
            Reason for extension
            <textarea
              className="mt-1"
              rows={4}
              value={extensionReason}
              onChange={(event) => setExtensionReason(event.target.value)}
              placeholder="Briefly explain why additional time is required."
            />
          </label>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={extensionBusy}
              onClick={() => setExtensionOpen(false)}
            >
              Cancel
            </Button>

            <Button
              disabled={extensionBusy}
              onClick={() => void requestDeadlineExtension()}
            >
              Submit extension request
            </Button>
          </div>
        </section>
      ) : null}
      {error ? (
        <div className="mt-3">
          <ErrorNotice message={error} />
        </div>
      ) : null}
      {message ? (
        <p className="mt-3 border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {message}
        </p>
      ) : null}

      <fieldset disabled={locked || busy} className="mt-5 space-y-6">
        <section className="rounded-md border border-stone-200 p-4">
          <h4 className="font-semibold text-stone-900">
            Preliminary declarations
          </h4>
          <p className="mt-2 text-sm text-stone-600">
            By confirming, I declare that:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-stone-600">
            <li>
              I have appropriate expertise to evaluate this manuscript
              objectively and competently.
            </li>
            <li>
              No actual, potential, or perceived conflict of interest prevents
              me from conducting an independent review.
            </li>
            <li>
              I have not uploaded and will not upload confidential manuscript or
              review material to public or external generative-AI platforms.
            </li>
          </ul>

          <label className="mt-3 flex items-start gap-2 text-sm text-stone-700">
            <input
              type="checkbox"
              className="mt-0.5 size-4 w-auto shrink-0"
              checked={preliminaryConfirmed}
              onChange={(event) =>
                setPreliminaryConfirmed(event.target.checked)
              }
            />
            <span>I confirm the preliminary reviewer declarations above.</span>
          </label>
        </section>

        <section>
          <h4 className="font-semibold text-stone-900">Evaluation criteria</h4>
          <p className="mt-1 text-sm text-stone-600">
            Select one rating for each criterion. A comment is required whenever
            a criterion is rated Weak.
          </p>
          <div className="mt-3 overflow-x-auto border border-stone-200">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-stone-50 text-left text-xs uppercase text-stone-500">
                <tr>
                  <th className="px-3 py-3">Criterion</th>
                  <th className="px-3 py-3">Rating</th>
                  <th className="px-3 py-3">Comments</th>
                </tr>
              </thead>
              <tbody>
                {evaluationCriteria.map((criterion, index) => (
                  <tr
                    key={criterion}
                    className="border-t border-stone-100 align-top"
                  >
                    <td className="px-3 py-3 font-medium text-stone-800">
                      {index + 1}. {criterion}
                    </td>
                    <td className="px-3 py-3">
                      <select
                        value={criteria[index]?.rating ?? ""}
                        onChange={(event) =>
                          updateCriterion(index, {
                            rating: event.target.value as Rating,
                          })
                        }
                      >
                        <option value="">Select</option>
                        {ratingLabels.map((rating) => (
                          <option key={rating.value} value={rating.value}>
                            {rating.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-3">
                      <textarea
                        rows={2}
                        value={criteria[index]?.comment ?? ""}
                        onChange={(event) =>
                          updateCriterion(index, {
                            comment: event.target.value,
                          })
                        }
                        placeholder={
                          criteria[index]?.rating === "WEAK"
                            ? "Required for a Weak rating"
                            : "Optional comment"
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 grid gap-1 text-xs text-stone-500 md:grid-cols-2">
            <p>
              <strong>Excellent:</strong> Fully meets or exceeds expected
              academic standards.
            </p>
            <p>
              <strong>Good:</strong> Meets the expected standard, with only
              limited improvement required.
            </p>
            <p>
              <strong>Adequate:</strong> Generally acceptable, but revision is
              required.
            </p>
            <p>
              <strong>Weak:</strong> Substantial deficiencies must be addressed.
            </p>
            <p>
              <strong>N/A:</strong> The criterion is not applicable to the
              manuscript.
            </p>
          </div>
        </section>

        <label className="block text-sm font-medium text-stone-700">
          Overall Assessment
          <p className="mb-1 mt-1 text-xs font-normal text-stone-500">
            Provide a concise and balanced assessment of the purpose,
            contribution, strengths, limitations, and publication potential.
          </p>
          <textarea
            rows={6}
            value={String(report.overallAssessment ?? "")}
            onChange={(event) =>
              setReport((current) => ({
                ...current,
                overallAssessment: event.target.value,
              }))
            }
          />
        </label>

        <label className="block text-sm font-medium text-stone-700">
          Major Comments
          <p className="mb-1 mt-1 text-xs font-normal text-stone-500">
            Identify substantive theoretical, methodological, empirical,
            interpretative, ethical, or structural issues. Number comments and
            explain the required revision or clarification.
          </p>
          <textarea
            rows={8}
            value={majorComments}
            onChange={(event) => setMajorComments(event.target.value)}
          />
        </label>

        <label className="block text-sm font-medium text-stone-700">
          Minor Comments
          <p className="mb-1 mt-1 text-xs font-normal text-stone-500">
            List limited corrections or improvements and identify the relevant
            page, section, table, figure, or line whenever possible.
          </p>
          <textarea
            rows={6}
            value={minorComments}
            onChange={(event) => setMinorComments(event.target.value)}
          />
        </label>

        <label className="block rounded-md border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-stone-700">
          Confidential Comments to the Editor
          <span className="ml-2 text-xs font-semibold uppercase text-amber-800">
            Editorial Office only | not for authors
          </span>
          <p className="mb-1 mt-2 text-xs font-normal text-stone-600">
            Use this section only for confidential concerns such as plagiarism,
            duplicate publication, data manipulation, authorship, undisclosed
            conflicts, AI misuse, fabricated references, or serious ethical
            concerns.
          </p>
          <textarea
            rows={6}
            value={String(report.confidentialCommentsToEditor ?? "")}
            onChange={(event) =>
              setReport((current) => ({
                ...current,
                confidentialCommentsToEditor: event.target.value,
              }))
            }
          />
        </label>

        <section className="rounded-md border border-stone-200 p-4">
          <h4 className="font-semibold text-stone-900">
            Editorial Recommendation
          </h4>
          <label className="mt-3 block text-sm font-medium text-stone-700">
            Recommendation
            <select
              className="mt-1"
              value={report.recommendation ?? ""}
              onChange={(event) =>
                setReport((current) => ({
                  ...current,
                  recommendation: event.target.value,
                }))
              }
            >
              <option value="">Select one recommendation</option>
              <option value="ACCEPT">
                Accept | suitable for publication without substantive revision
              </option>
              <option value="MINOR_REVISION">
                Minor Revision | limited corrections
              </option>
              <option value="MAJOR_REVISION">
                Major Revision | substantial changes required
              </option>
              <option value="RESUBMIT_FOR_REVIEW">
                Reject and Resubmit | fundamentally reworked manuscript may be
                reconsidered
              </option>
              <option value="REJECT">
                Reject | major limitations cannot reasonably be addressed
              </option>
            </select>
          </label>
          <label className="mt-3 block text-sm font-medium text-stone-700">
            Rationale for Recommendation
            <textarea
              rows={5}
              value={recommendationRationale}
              onChange={(event) =>
                setRecommendationRationale(event.target.value)
              }
            />
          </label>
        </section>

        <label className="text-sm font-medium text-stone-700">
          Anonymous annotated file (optional)
          <input
            className="mt-1"
            type="file"
            accept=".pdf,.doc,.docx,.txt"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void uploadAnnotation(file);
            }}
          />
        </label>

        <section className="rounded-md border border-stone-200 p-4">
          <h4 className="font-semibold text-stone-900">Review Completion</h4>
          <p className="mt-2 text-sm text-stone-600">
            By submitting, you confirm that the review was prepared
            independently, objectively, constructively, and solely on academic
            and ethical grounds; that the assessment and recommendation are your
            own; that the recommendation is consistent with the review; and that
            confidential manuscript material was not shared with unauthorized
            persons, services, or public/external AI platforms.
          </p>
          <label className="mt-3 flex items-start gap-2 text-sm text-stone-700">
            <input
              type="checkbox"
              className="mt-0.5 size-4 w-auto shrink-0"
              checked={completionConfirmed}
              onChange={(event) => setCompletionConfirmed(event.target.checked)}
            />
            <span>
              I confirm and approve the completed review and the declarations
              above.
            </span>
          </label>
        </section>
      </fieldset>

      {!locked ? (
        <div className="mt-5 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void save(true)}
          >
            <Save size={16} /> Save draft
          </Button>
          <ReviewerWithdrawal assignment={assignment} />
          <Button disabled={busy} onClick={() => void save(false)}>
            <Send size={16} /> Submit Final Review
          </Button>
        </div>
      ) : (
        <p className="mt-4 text-sm text-stone-600">
          This review has been submitted and is read-only unless reopened by an
          authorized editor.
        </p>
      )}
    </section>
  );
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
