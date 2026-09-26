"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { PERMISSIONS } from "@jms/shared";
import { StatusBadge } from "@jms/ui";
import { AppShell, DataTable } from "../../../components/app-shell";
import { useAuth } from "../../../lib/auth";

type ProductionRow = {
  id: string;
  manuscriptId: string;
  status: string;
  readyForPublicationAt: string | null;
  publishedAt: string | null;
  doi: string | null;
  manuscript: {
    id: string;
    manuscriptId: string | null;
    title: string;
    status: string;
  };
};

export default function PublicationPage() {
  const { authFetch } = useAuth();
  const [rows, setRows] = useState<ProductionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    setError(null);

    authFetch("/production")
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await response.text());
        }

        return response.json() as Promise<ProductionRow[]>;
      })
      .then((payload) => {
        if (!cancelled) {
          setRows(payload);
        }
      })
      .catch((reason) => {
        if (!cancelled) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load publication records.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authFetch]);

  const publicationRows = useMemo(
    () =>
      rows.filter(
        (row) => row.status === "READY" || row.status === "PUBLISHED",
      ),
    [rows],
  );

  return (
    <AppShell
      title="Publication"
      crumb="Editorial"
      requiredPermission={[
        PERMISSIONS.productionView,
        PERMISSIONS.publicationManage,
      ]}
    >
      {error ? (
        <section className="mb-4 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </section>
      ) : null}

      <DataTable>
        <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
          <div>
            <h2 className="text-base font-semibold text-stone-950">
              Publication queue
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              Manuscripts ready for final publication and previously published
              records.
            </p>
          </div>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs uppercase text-stone-500">
            <tr>
              <th className="px-4 py-3">Manuscript ID</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Ready / Published</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={5}>
                  Loading publication records...
                </td>
              </tr>
            ) : publicationRows.length ? (
              publicationRows.map((row) => (
                <tr
                  key={row.id}
                  className="border-t border-stone-100 hover:bg-stone-50"
                >
                  <td className="px-4 py-3 font-semibold text-moss">
                    {row.manuscript.manuscriptId ?? "Draft"}
                  </td>

                  <td className="px-4 py-3 text-stone-900">
                    {row.manuscript.title}
                  </td>

                  <td className="px-4 py-3">
                    <StatusBadge
                      tone={row.status === "PUBLISHED" ? "green" : "blue"}
                    >
                      {row.status === "PUBLISHED"
                        ? "Published"
                        : "Ready for Publication"}
                    </StatusBadge>
                  </td>

                  <td className="px-4 py-3 text-stone-600">
                    {row.status === "PUBLISHED" && row.publishedAt
                      ? new Date(row.publishedAt).toLocaleString()
                      : row.readyForPublicationAt
                        ? new Date(row.readyForPublicationAt).toLocaleString()
                        : "Not set"}
                  </td>

                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/editor/submissions/${row.manuscript.id}`}
                      className="inline-flex items-center gap-1 font-medium text-moss hover:underline"
                    >
                      Open
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={5}>
                  No manuscripts are currently ready for publication or
                  published.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </DataTable>
    </AppShell>
  );
}
