"use client";

import { Download, Save, Send } from "lucide-react";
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
  invitationResponseDueAt: string | null;
  reviewDueAt: string | null;
  confidentialityAgreementAccepted: boolean;
  status: string;
  manuscript: {
    id: string;
    manuscriptId: string;
    title: string;
    status: string;
  };
  version: { id: string; versionId: string; versionNumber: number };
  reviewRound: { id: string; roundNumber: number; status: string } | null;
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
                <td className="px-4 py-6 text-stone-600" colSpan={5}>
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
                </tr>
              ))
            ) : (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={5}>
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
          <header className="border-b border-stone-200 pb-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-sm text-stone-500">
                  Round {assignment.reviewRound?.roundNumber ?? 1} ·{" "}
                  {assignment.version.versionId}
                </p>
                <h2 className="mt-1 text-2xl font-semibold text-stone-950">
                  {assignment.manuscript.title}
                </h2>
              </div>
              <StatusBadge tone={statusTone(assignment.status)}>
                {formatStatus(assignment.status)}
              </StatusBadge>
            </div>
          </header>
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

function InvitationResponse({
  assignment,
  reload,
}: {
  assignment: ReviewerAssignment;
  reload: () => Promise<void>;
}) {
  const { authFetch } = useAuth();
  const [conflict, setConflict] = useState("");
  const [confidentiality, setConfidentiality] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function respond(response: "ACCEPTED" | "DECLINED") {
    setBusy(true);
    setError(null);
    try {
      await parseResponse(
        await authFetch(`/reviewer-assignments/${assignment.id}/respond`, {
          method: "PATCH",
          body: JSON.stringify({
            response,
            conflictOfInterestDeclaration: conflict,
            confidentialityAgreementAccepted:
              response === "ACCEPTED" && confidentiality,
            declineReason: response === "DECLINED" ? declineReason : undefined,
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

  return (
    <section className="border-y border-stone-200 bg-white py-5">
      <h3 className="text-base font-semibold text-stone-950">
        Invitation response
      </h3>
      {error ? (
        <div className="mt-3">
          <ErrorNotice message={error} />
        </div>
      ) : null}
      <label className="mt-4 block text-sm font-medium text-stone-700">
        Conflict-of-interest declaration
        <textarea
          className="mt-1"
          rows={3}
          required
          value={conflict}
          onChange={(event) => setConflict(event.target.value)}
        />
      </label>
      <label className="mt-3 flex items-center gap-3 text-sm text-stone-700">
        <input
          className="size-4 w-auto"
          type="checkbox"
          checked={confidentiality}
          onChange={(event) => setConfidentiality(event.target.checked)}
        />
        I accept the confidentiality terms.
      </label>
      <label className="mt-3 block text-sm font-medium text-stone-700">
        Decline reason
        <input
          className="mt-1"
          value={declineReason}
          onChange={(event) => setDeclineReason(event.target.value)}
        />
      </label>
      <div className="mt-4 flex gap-2">
        <Button
          disabled={busy || !conflict.trim() || !confidentiality}
          onClick={() => void respond("ACCEPTED")}
        >
          Accept invitation
        </Button>
        <Button
          variant="secondary"
          disabled={busy || !conflict.trim() || !declineReason.trim()}
          onClick={() => void respond("DECLINED")}
        >
          Decline
        </Button>
      </div>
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
                {formatStatus(file.category)} ·{" "}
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

const reviewFields = [
  ["overallAssessment", "Overall assessment"],
  ["originalityAssessment", "Originality"],
  ["methodologyAssessment", "Methodology"],
  ["literatureReviewAssessment", "Literature review"],
  ["clarityStructureAssessment", "Clarity and structure"],
  ["academicContributionAssessment", "Academic contribution"],
  ["ethicsConcerns", "Ethics concerns (optional)"],
  ["commentsToAuthors", "Comments to authors"],
  [
    "confidentialCommentsToEditor",
    "Confidential comments to editor (optional)",
  ],
  ["conflictOfInterestDeclaration", "Conflict-of-interest declaration"],
] as const;

function ReviewForm({
  assignment,
  reload,
}: {
  assignment: ReviewerAssignment;
  reload: () => Promise<void>;
}) {
  const { authFetch } = useAuth();
  const [report, setReport] = useState<Partial<ReviewReport>>({
    recommendation: "MAJOR_REVISION",
  });
  const [annotatedFileId, setAnnotatedFileId] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    authFetch(`/review-reports/assignment/${assignment.id}`)
      .then(parseResponse<{ reviewReports: ReviewReport[] }>)
      .then((payload) => {
        if (payload.reviewReports[0]) {
          setReport(payload.reviewReports[0]);
          setAnnotatedFileId(
            payload.reviewReports[0].annotatedFileId ?? undefined,
          );
        }
      })
      .catch((reason) =>
        setError(
          reason instanceof Error ? reason.message : "Unable to load report.",
        ),
      );
  }, [assignment.id, authFetch]);

  const locked = Boolean(report.lockedAt);

  async function save(draft: boolean) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const saved = await parseResponse<ReviewReport>(
        await authFetch("/review-reports", {
          method: "POST",
          body: JSON.stringify({
            ...report,
            assignmentId: assignment.id,
            annotatedFileId,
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
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-stone-950">
          Structured review report
        </h3>
        {locked ? (
          <StatusBadge tone="green">Submitted</StatusBadge>
        ) : (
          <StatusBadge tone="yellow">Draft</StatusBadge>
        )}
      </div>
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
      <fieldset
        disabled={locked || busy}
        className="mt-4 grid gap-4 md:grid-cols-2"
      >
        <label className="text-sm font-medium text-stone-700">
          Recommendation
          <select
            className="mt-1"
            value={report.recommendation ?? "MAJOR_REVISION"}
            onChange={(event) =>
              setReport((current) => ({
                ...current,
                recommendation: event.target.value,
              }))
            }
          >
            <option value="ACCEPT">Accept</option>
            <option value="MINOR_REVISION">Minor revision</option>
            <option value="MAJOR_REVISION">Major revision</option>
            <option value="REJECT">Reject</option>
            <option value="RESUBMIT_FOR_REVIEW">Resubmit for review</option>
          </select>
        </label>
        {reviewFields.map(([key, label]) => (
          <label key={key} className="text-sm font-medium text-stone-700">
            {label}
            <textarea
              className="mt-1"
              rows={4}
              value={String(report[key] ?? "")}
              onChange={(event) =>
                setReport((current) => ({
                  ...current,
                  [key]: event.target.value,
                }))
              }
            />
          </label>
        ))}
        <label className="text-sm font-medium text-stone-700 md:col-span-2">
          Anonymous annotated file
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
      </fieldset>
      {!locked ? (
        <div className="mt-4 flex gap-2">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void save(true)}
          >
            <Save size={16} /> Save draft
          </Button>
          <Button disabled={busy} onClick={() => void save(false)}>
            <Send size={16} /> Submit final
          </Button>
        </div>
      ) : null}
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
