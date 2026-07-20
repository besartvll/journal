"use client";

import { AlertTriangle, CheckCircle2, Clock, FileText } from "lucide-react";
import { useEffect, useState } from "react";
import { StatusBadge } from "@jms/ui";
import { PERMISSIONS } from "@jms/shared";
import { AppShell, DataTable, Metric } from "./app-shell";
import { useAuth } from "../lib/auth";

type DashboardData = {
  cards: Record<string, number>;
  manuscripts: Array<{
    id: string;
    manuscriptId: string;
    title: string;
    articleType: string;
    status: string;
    submittedAt: string | null;
    editor: string;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string;
    createdAt: string;
  }>;
};

export function DashboardView({
  title = "Workspace dashboard",
  crumb,
}: {
  title?: string;
  crumb?: string;
}) {
  const { authFetch } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    authFetch("/dashboard/me")
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.json() as Promise<DashboardData>;
      })
      .then((payload) => {
        if (!cancelled) setData(payload);
      })
      .catch((dashboardError) => {
        if (!cancelled) {
          setError(
            dashboardError instanceof Error
              ? dashboardError.message
              : "Unable to load dashboard metrics.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authFetch]);

  return (
    <AppShell
      title={title}
      crumb={crumb}
      requiredPermission={[
        PERMISSIONS.manuscriptsReadOwn,
        PERMISSIONS.manuscriptsReadAssigned,
        PERMISSIONS.manuscriptsReadAll,
        PERMISSIONS.auditRead,
        PERMISSIONS.productionView,
      ]}
    >
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {["", "", "", ""].map((_, index) => (
            <section
              key={index}
              className="h-32 animate-pulse bg-white shadow-sm"
            />
          ))}
        </div>
      ) : error ? (
        <section className="border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </section>
      ) : data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Metric
              label="Accessible manuscripts"
              value={data.cards.manuscriptTotal ?? 0}
              detail="Records visible to this role"
            />
            <Metric
              label="Reviews due soon"
              value={data.cards.dueSoonReviews ?? 0}
              detail="Next seven calendar days"
              tone="yellow"
            />
            <Metric
              label="Overdue reviews"
              value={data.cards.overdueReviews ?? 0}
              detail="Visible overdue assignments"
              tone="red"
            />
            <Metric
              label="Unread notifications"
              value={data.cards.unreadNotifications ?? 0}
              detail="Permission-aware alerts"
              tone="green"
            />
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_360px]">
            <DataTable>
              <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
                <h2 className="text-base font-semibold text-stone-950">
                  Manuscript register
                </h2>
                <StatusBadge tone="blue">Live database</StatusBadge>
              </div>
              <table className="w-full text-left text-sm">
                <thead className="bg-stone-50 text-xs uppercase text-stone-500">
                  <tr>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Title</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Submitted</th>
                    <th className="px-4 py-3">Editor</th>
                  </tr>
                </thead>
                <tbody>
                  {data.manuscripts.length ? (
                    data.manuscripts.map((row) => (
                      <tr key={row.id} className="border-t border-stone-100">
                        <td className="px-4 py-3 font-semibold text-moss">
                          {row.manuscriptId}
                        </td>
                        <td className="px-4 py-3 text-stone-900">
                          {row.title}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={statusTone(row.status)}>
                            {formatStatus(row.status)}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-stone-700">
                          {row.submittedAt
                            ? new Date(row.submittedAt).toLocaleDateString()
                            : "Draft"}
                        </td>
                        <td className="px-4 py-3 text-stone-700">
                          {row.editor}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td className="px-4 py-6 text-stone-600" colSpan={5}>
                        No manuscripts are currently visible to this workspace.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </DataTable>

            <section className="grid content-start gap-4">
              <AlertCard
                icon={AlertTriangle}
                title="Overdue reviews"
                body={`${data.cards.overdueReviews ?? 0} visible assignments are overdue`}
                tone="red"
              />
              <AlertCard
                icon={Clock}
                title="Due soon"
                body={`${data.cards.dueSoonReviews ?? 0} reviews are due in the next seven days`}
                tone="yellow"
              />
              <AlertCard
                icon={CheckCircle2}
                title="Production queue"
                body={`${data.cards.acceptedAwaitingProduction ?? 0} manuscripts are accepted or in production`}
                tone="green"
              />
              <AlertCard
                icon={FileText}
                title="Recent activity"
                body={`${data.recentActivity.length} audit entries are visible`}
                tone="neutral"
              />
            </section>
          </div>
        </>
      ) : null}
    </AppShell>
  );
}

function AlertCard({
  icon: Icon,
  title,
  body,
  tone,
}: {
  icon: typeof AlertTriangle;
  title: string;
  body: string;
  tone: "red" | "yellow" | "green" | "neutral";
}) {
  return (
    <div className="flex gap-3 bg-white p-4 shadow-sm">
      <Icon
        className={
          tone === "red"
            ? "text-red-700"
            : tone === "yellow"
              ? "text-amber-600"
              : tone === "green"
                ? "text-emerald-700"
                : "text-stone-500"
        }
        size={20}
      />
      <div>
        <p className="font-medium text-stone-950">{title}</p>
        <p className="text-sm text-stone-600">{body}</p>
      </div>
    </div>
  );
}

function formatStatus(status: string) {
  return status
    .toLowerCase()
    .split("_")
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

function statusTone(status: string) {
  if (status.includes("ACCEPTED") || status.includes("PUBLISHED"))
    return "green";
  if (status.includes("REJECTED") || status.includes("WITHDRAWN")) return "red";
  if (status.includes("REVIEW") || status.includes("REVISION")) return "blue";
  return "neutral";
}
