"use client";

import { ArrowRight, Filter, Plus } from "lucide-react";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { Button, StatusBadge } from "@jms/ui";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { AppShell, DataTable } from "../../components/app-shell";
import {
  formatSubmissionStatus,
  statusTone,
} from "../../components/workflow-queue";
import { useAuth } from "../../lib/auth";

type ManuscriptRow = {
  id: string;
  manuscriptId: string | null;
  title: string;
  status: string;
  submissionDate: string | null;
  articleType: { name: string };
  currentVersion: { versionNumber: number } | null;
};

export default function ManuscriptsPage() {
  const { activeRole, authFetch, hasPermission } = useAuth();
  const [rows, setRows] = useState<ManuscriptRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  function load(nextSearch = search) {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      page: "1",
      pageSize: "20",
      ...(nextSearch ? { search: nextSearch } : {}),
    });
    authFetch(`/manuscripts?${params.toString()}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.json() as Promise<{ items: ManuscriptRow[] }>;
      })
      .then((payload) => setRows(payload.items))
      .catch((listError) =>
        setError(
          listError instanceof Error
            ? listError.message
            : "Unable to load manuscripts.",
        ),
      )
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load("");
  }, []);

  function onSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    load(search);
  }

  const canSubmit =
    hasPermission(PERMISSIONS.manuscriptsCreate) ||
    hasPermission(PERMISSIONS.manuscriptsSubmit);
  const isEditorialWorkspace =
    activeRole === ROLE_KEYS.managingEditor ||
    activeRole === ROLE_KEYS.editorInChief;
  const isAuthorWorkspace = activeRole === ROLE_KEYS.author;

  return (
    <AppShell
      title={isAuthorWorkspace ? "My manuscripts" : "Manuscript register"}
      crumb={isAuthorWorkspace ? "Workspace" : "Editorial"}
      requiredPermission={[
        PERMISSIONS.manuscriptsReadOwn,
        PERMISSIONS.manuscriptsReadAssigned,
        PERMISSIONS.manuscriptsReadAll,
        PERMISSIONS.productionView,
      ]}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <form className="flex gap-2" onSubmit={onSearch}>
          <input
            className="w-80"
            aria-label="Search manuscript register"
            placeholder="Search by ID, title, author, DOI"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Button variant="secondary" disabled={loading}>
            <Filter size={16} /> {loading ? "Loading" : "Apply"}
          </Button>
        </form>
        {canSubmit ? (
          <Link href="/manuscripts/new">
            <Button>
              <Plus size={16} /> New submission
            </Button>
          </Link>
        ) : null}
      </div>
      {error ? (
        <section className="mb-4 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </section>
      ) : null}
      <DataTable>
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs uppercase text-stone-500">
            <tr>
              <th className="px-4 py-3">Manuscript ID</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Article type</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Submitted</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={6}>
                  Loading manuscripts...
                </td>
              </tr>
            ) : rows.length ? (
              rows.map((row) => {
                const href = isEditorialWorkspace
                  ? `/editor/submissions/${row.id}`
                  : `/manuscripts/${row.id}`;
                return (
                  <tr
                    key={row.id}
                    className="border-t border-stone-100 hover:bg-stone-50"
                  >
                    <td className="px-4 py-3 font-semibold text-moss">
                      <Link className="hover:underline" href={href}>
                        {row.manuscriptId ?? "Draft"}
                      </Link>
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
                      {row.submissionDate
                        ? new Date(row.submissionDate).toLocaleDateString()
                        : "Draft"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={href}
                        className="inline-flex items-center gap-1 text-sm font-medium text-moss hover:underline"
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
                  No manuscripts match your current access scope.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </DataTable>
    </AppShell>
  );
}

