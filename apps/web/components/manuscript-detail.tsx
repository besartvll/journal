"use client";

import {
  CheckCircle2,
  Pencil,
  Play,
  RefreshCw,
  Search,
  Send,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { Button, StatusBadge } from "@jms/ui";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { AppShell, DataTable } from "./app-shell";
import {
  ErrorNotice,
  formatStatus,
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
  authors: Array<{
    authorOrder: number;
    affiliation: string | null;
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

export function ManuscriptDetail({ manuscriptId }: { manuscriptId: string }) {
  const { accessToken, activeRole, authFetch } = useAuth();
  const [manuscript, setManuscript] = useState<Manuscript | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      setManuscript(
        await parseResponse<Manuscript>(
          await authFetch(`/manuscripts/${manuscriptId}`),
        ),
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to load manuscript.",
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken, authFetch, manuscriptId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <AppShell
      title={manuscript?.manuscriptId ?? "Manuscript"}
      crumb="Workflow"
      requiredPermission={[
        PERMISSIONS.manuscriptsReadOwn,
        PERMISSIONS.manuscriptsReadAssigned,
        PERMISSIONS.manuscriptsReadAll,
      ]}
    >
      {error ? <ErrorNotice message={error} /> : null}
      {loading ? (
        <p className="text-sm text-stone-600">Loading manuscript...</p>
      ) : manuscript ? (
        <div className="grid gap-6">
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
                  {formatStatus(manuscript.status)}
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

          {activeRole !== ROLE_KEYS.reviewer && manuscript.authors.length ? (
            <AuthorList manuscript={manuscript} />
          ) : null}

          {activeRole === ROLE_KEYS.managingEditor ||
          activeRole === ROLE_KEYS.editorInChief ? (
            <EditorialActions manuscript={manuscript} reload={load} />
          ) : null}

          {activeRole === ROLE_KEYS.handlingEditor ? (
            <HandlingEditorActions manuscript={manuscript} reload={load} />
          ) : null}

          {activeRole === ROLE_KEYS.author &&
          manuscript.status === "RETURNED_FOR_TECHNICAL_CORRECTIONS" ? (
            <AuthorCorrection manuscript={manuscript} reload={load} />
          ) : null}

          {activeRole !== ROLE_KEYS.reviewer ? (
            <Timeline manuscript={manuscript} />
          ) : null}
        </div>
      ) : null}
    </AppShell>
  );
}

function AuthorList({ manuscript }: { manuscript: Manuscript }) {
  return (
    <section>
      <h3 className="text-base font-semibold text-stone-950">Authors</h3>
      <dl className="mt-3 grid gap-2 md:grid-cols-2">
        {manuscript.authors.map((entry) => (
          <div
            key={`${entry.authorOrder}-${entry.author.email}`}
            className="border-b border-stone-200 pb-3 text-sm"
          >
            <dt className="font-medium text-stone-900">
              {entry.authorOrder}. {entry.author.fullName}
            </dt>
            <dd className="text-stone-600">
              {entry.affiliation ?? "No affiliation"}
              {entry.author.orcid ? ` · ORCID ${entry.author.orcid}` : ""}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function EditorialActions({
  manuscript,
  reload,
}: {
  manuscript: Manuscript;
  reload: () => Promise<void>;
}) {
  if (["SUBMITTED", "ADMINISTRATIVE_CHECK"].includes(manuscript.status)) {
    return <ScreeningForm manuscript={manuscript} reload={reload} />;
  }
  if (manuscript.status === "AWAITING_EDITOR_ASSIGNMENT") {
    return <EditorAssignmentForm manuscript={manuscript} reload={reload} />;
  }
  return null;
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
}: {
  manuscript: Manuscript;
  reload: () => Promise<void>;
}) {
  const { authFetch } = useAuth();
  const [checks, setChecks] = useState<Record<string, boolean>>(
    Object.fromEntries(screeningChecks.map(([key]) => [key, true])),
  );
  const [outcome, setOutcome] = useState("PROCEED_TO_REVIEW");
  const [message, setMessage] = useState("");
  const [plagiarismNotes, setPlagiarismNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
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
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Screening failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="border-y border-stone-200 bg-white py-5" onSubmit={submit}>
      <h3 className="text-base font-semibold text-stone-950">
        Initial editorial screening
      </h3>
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
          Outcome
          <select
            className="mt-1"
            value={outcome}
            onChange={(event) => setOutcome(event.target.value)}
          >
            <option value="PROCEED_TO_REVIEW">Proceed to peer review</option>
            <option value="RETURN_FOR_CORRECTION">Return for correction</option>
            <option value="DESK_REJECT">Desk reject</option>
          </select>
        </label>
        <label className="text-sm font-medium text-stone-700">
          Plagiarism notes
          <input
            className="mt-1"
            value={plagiarismNotes}
            onChange={(event) => setPlagiarismNotes(event.target.value)}
          />
        </label>
      </div>
      <label className="mt-4 block text-sm font-medium text-stone-700">
        Message
        <textarea
          className="mt-1"
          rows={4}
          required
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </label>
      <Button className="mt-4" disabled={busy}>
        <CheckCircle2 size={16} /> {busy ? "Saving" : "Complete screening"}
      </Button>
    </form>
  );
}

function EditorAssignmentForm({
  manuscript,
  reload,
}: {
  manuscript: Manuscript;
  reload: () => Promise<void>;
}) {
  const { authFetch } = useAuth();
  const [editors, setEditors] = useState<
    Array<{
      id: string;
      fullName: string;
      institution: string | null;
      _count: { editorAssignments: number };
    }>
  >([]);
  const [editorId, setEditorId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      );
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
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Assignment failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="border-y border-stone-200 bg-white py-5" onSubmit={assign}>
      <h3 className="text-base font-semibold text-stone-950">
        Assign Handling Editor
      </h3>
      {error ? (
        <div className="mt-3">
          <ErrorNotice message={error} />
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="min-w-80 flex-1 text-sm font-medium text-stone-700">
          Eligible editor
          <select
            className="mt-1"
            required
            value={editorId}
            onChange={(event) => setEditorId(event.target.value)}
          >
            {editors.map((editor) => (
              <option key={editor.id} value={editor.id}>
                {editor.fullName} · {editor._count.editorAssignments} active
              </option>
            ))}
          </select>
        </label>
        <Button disabled={busy || !editorId}>
          <UserPlus size={16} /> {busy ? "Assigning" : "Assign"}
        </Button>
      </div>
    </form>
  );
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
                      {assignment.status === "INVITATION_SENT" &&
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
    </section>
  );
}

function AuthorCorrection({
  manuscript,
  reload,
}: {
  manuscript: Manuscript;
  reload: () => Promise<void>;
}) {
  const { authFetch } = useAuth();
  const [title, setTitle] = useState(manuscript.title);
  const [abstract, setAbstract] = useState(manuscript.abstract);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function saveAndSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await parseResponse(
        await authFetch(`/manuscripts/${manuscript.id}`, {
          method: "PATCH",
          body: JSON.stringify({ title, abstract }),
        }),
      );
      await parseResponse(
        await authFetch(`/manuscripts/${manuscript.id}/submit`, {
          method: "POST",
          body: "{}",
        }),
      );
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Resubmission failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="border-y border-stone-200 bg-white py-5"
      onSubmit={saveAndSubmit}
    >
      <h3 className="text-base font-semibold text-stone-950">
        Technical correction
      </h3>
      {error ? (
        <div className="mt-3">
          <ErrorNotice message={error} />
        </div>
      ) : null}
      <label className="mt-4 block text-sm font-medium text-stone-700">
        Title
        <input
          className="mt-1"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label className="mt-4 block text-sm font-medium text-stone-700">
        Abstract
        <textarea
          className="mt-1"
          rows={6}
          value={abstract}
          onChange={(event) => setAbstract(event.target.value)}
        />
      </label>
      <Button className="mt-4" disabled={busy}>
        <Send size={16} /> {busy ? "Submitting" : "Save and resubmit"}
      </Button>
    </form>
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
