"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { StatusBadge } from "@jms/ui";
import { AppShell, DataTable } from "./app-shell";
import { ROLE_KEYS } from "@jms/shared";
import { ArrowRight } from "lucide-react";
import { useAuth } from "../lib/auth";

type QueueRow = {
  id: string;
  manuscriptId: string | null;
  title: string;
  status: string;
  submissionDate: string | null;
  updatedAt: string;
  articleType: { name: string };
  currentVersion: { versionNumber: number } | null;
};

export function WorkflowQueue({
  title,
  crumb,
  requiredPermission,
  statuses,
}: {
  title: string;
  crumb: string;
  requiredPermission: string | readonly string[];
  statuses?: string[];
}) {
  const { accessToken, activeRole, authFetch } = useAuth();
  const [rows, setRows] = useState<QueueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    authFetch("/manuscripts?page=1&pageSize=100")
      .then(parseResponse<{ items: QueueRow[] }>)
      .then((payload) => setRows(payload.items))
      .catch((reason) =>
        setError(
          reason instanceof Error ? reason.message : "Unable to load queue.",
        ),
      )
      .finally(() => setLoading(false));
  }, [accessToken, authFetch]);

  const visible = statuses?.length
    ? rows.filter((row) => statuses.includes(row.status))
    : rows;
  const isEditorialWorkspace =
    activeRole === ROLE_KEYS.managingEditor ||
    activeRole === ROLE_KEYS.editorInChief;

  return (
    <AppShell
      title={title}
      crumb={crumb}
      requiredPermission={requiredPermission}
    >
      {error ? <ErrorNotice message={error} /> : null}
      <DataTable>
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs uppercase text-stone-500">
            <tr>
              <th className="px-4 py-3">Reference</th>
              <th className="px-4 py-3">Manuscript</th>
              <th className="px-4 py-3">Article type</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Updated</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={6}>
                  Loading workflow queue...
                </td>
              </tr>
            ) : visible.length ? (
              visible.map((row) => {
                const href = isEditorialWorkspace
                  ? `/editor/submissions/${row.id}`
                  : `/manuscripts/${row.id}`;
                return (
                  <tr
                    key={row.id}
                    className="border-t border-stone-100 hover:bg-stone-50"
                  >
                    <td className="px-4 py-3 font-semibold text-moss">
                      <Link href={href}>{row.manuscriptId ?? "Draft"}</Link>
                    </td>
                    <td className="px-4 py-3">
                      <Link className="hover:underline" href={href}>
                        {row.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-stone-600">
                      {row.articleType.name}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge tone={statusTone(row.status)}>
                        {formatSubmissionStatus(
                          row.status,
                          row.currentVersion?.versionNumber,
                        )}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3 text-stone-600">
                      {new Date(row.updatedAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={href}
                        className="inline-flex items-center gap-1 font-medium text-moss hover:underline"
                      >
                        {isEditorialWorkspace ? "Open screening" : "Open"}
                        <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={6}>
                  No manuscripts are waiting in this queue.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </DataTable>
    </AppShell>
  );
}

export function ErrorNotice({ message }: { message: string }) {
  return (
    <section className="mb-4 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
      {message}
    </section>
  );
}

export async function parseResponse<T>(response: Response) {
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

export function formatStatus(status: string) {
  const workflowLabels: Record<string, string> = {
    ADMINISTRATIVE_CHECK: "Screening in progress",
    RETURNED_FOR_TECHNICAL_CORRECTIONS: "Returned for correction",
    AWAITING_EDITOR_ASSIGNMENT: "Screening passed",
    EDITOR_ASSIGNED: "Handling Editor assigned",
  };
  if (workflowLabels[status]) return workflowLabels[status];
  return status
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function formatSubmissionStatus(
  status: string,
  currentVersionNumber?: number,
) {
  if (status === "SUBMITTED" && (currentVersionNumber ?? 0) > 1) {
    return "Resubmitted";
  }
  return formatStatus(status);
}

export function statusTone(status: string) {
  if (status === "AWAITING_EDITOR_ASSIGNMENT") return "green";
  if (status === "RETURNED_FOR_TECHNICAL_CORRECTIONS") return "yellow";
  if (status.includes("COMPLETED") || status.includes("ACCEPTED"))
    return "green";
  if (status.includes("REJECTED") || status.includes("DECLINED")) return "red";
  if (status.includes("REVIEW") || status.includes("INVITED")) return "blue";
  return "neutral";
}
