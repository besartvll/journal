"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { StatusBadge } from "@jms/ui";
import { AppShell, DataTable } from "./app-shell";
import { useAuth } from "../lib/auth";

type QueueRow = {
  id: string;
  manuscriptId: string | null;
  title: string;
  status: string;
  submissionDate: string | null;
  updatedAt: string;
  articleType: { name: string };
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
  const { accessToken, authFetch } = useAuth();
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
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={5}>
                  Loading workflow queue...
                </td>
              </tr>
            ) : visible.length ? (
              visible.map((row) => (
                <tr key={row.id} className="border-t border-stone-100">
                  <td className="px-4 py-3 font-semibold text-moss">
                    <Link href={`/manuscripts/${row.id}`}>
                      {row.manuscriptId ?? "Draft"}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      className="hover:underline"
                      href={`/manuscripts/${row.id}`}
                    >
                      {row.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-stone-600">
                    {row.articleType.name}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={statusTone(row.status)}>
                      {formatStatus(row.status)}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-stone-600">
                    {new Date(row.updatedAt).toLocaleDateString()}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={5}>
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
  return status
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function statusTone(status: string) {
  if (status.includes("COMPLETED") || status.includes("ACCEPTED"))
    return "green";
  if (status.includes("REJECTED") || status.includes("DECLINED")) return "red";
  if (status.includes("REVIEW") || status.includes("INVITED")) return "blue";
  return "neutral";
}
