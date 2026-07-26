"use client";

import { StatusBadge } from "@jms/ui";
import { ROLE_DEFINITIONS, ROLE_KEYS, type RoleKey } from "@jms/shared";
import { useEffect, useState } from "react";
import { AppShell, DataTable, Metric } from "./app-shell";
import { useAuth } from "../lib/auth";

type DashboardData = {
  workspace: string;
  metrics: Array<{
    key: string;
    label: string;
    value: number | string;
    detail: string;
    tone?: "neutral" | "green" | "yellow" | "red";
  }>;
  records: Array<{
    id: string;
    reference: string;
    title: string;
    status: string;
    date: string | null;
  }>;
  breakdown?: Array<{ label: string; value: number }>;
};

const DASHBOARD_ENDPOINTS: Record<RoleKey, string> = {
  SYSTEM_ADMINISTRATOR: "/dashboard/admin",
  EDITOR_IN_CHIEF: "/dashboard/editorial",
  MANAGING_EDITOR: "/dashboard/editorial",
  HANDLING_EDITOR: "/dashboard/handling-editor",
  REVIEWER: "/dashboard/reviewer",
  AUTHOR: "/dashboard/author",
  PRODUCTION_EDITOR: "/dashboard/production",
  READ_ONLY_AUDITOR: "/dashboard/audit",
};

export function DashboardView({
  title = "Workspace dashboard",
  crumb,
}: {
  title?: string;
  crumb?: string;
}) {
  const { activeRole, authFetch } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const roleKey =
    activeRole && activeRole in DASHBOARD_ENDPOINTS
      ? (activeRole as RoleKey)
      : null;

  useEffect(() => {
    let cancelled = false;
    if (!roleKey) {
      setLoading(false);
      setError("No active workspace is assigned.");
      return;
    }
    setLoading(true);
    setError(null);
    authFetch(DASHBOARD_ENDPOINTS[roleKey])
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
  }, [authFetch, roleKey]);

  const requiredPermission = roleKey
    ? ROLE_DEFINITIONS[roleKey].dashboardPermission
    : ROLE_DEFINITIONS[ROLE_KEYS.author].dashboardPermission;

  return (
    <AppShell
      title={title}
      crumb={crumb}
      requiredPermission={requiredPermission}
    >
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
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
            {data.metrics.map((item) => (
              <Metric
                key={item.key}
                label={item.label}
                value={item.value}
                detail={item.detail}
                tone={item.tone}
              />
            ))}
          </div>

          <div
            className={`mt-6 grid gap-6 ${
              data.breakdown?.length ? "xl:grid-cols-[1fr_320px]" : ""
            }`}
          >
            <DataTable>
              <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
                <h2 className="text-base font-semibold text-stone-950">
                  Recent workspace records
                </h2>
                <StatusBadge tone="blue">Live database</StatusBadge>
              </div>
              <table className="w-full text-left text-sm">
                <thead className="bg-stone-50 text-xs uppercase text-stone-500">
                  <tr>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Record</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {data.records.length ? (
                    data.records.map((record) => (
                      <tr key={record.id} className="border-t border-stone-100">
                        <td className="px-4 py-3 font-semibold text-moss">
                          {record.reference}
                        </td>
                        <td className="px-4 py-3 text-stone-900">
                          {record.title}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={statusTone(record.status)}>
                            {formatStatus(record.status)}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-stone-700">
                          {record.date
                            ? new Date(record.date).toLocaleDateString()
                            : "Not set"}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td className="px-4 py-6 text-stone-600" colSpan={4}>
                        No records are currently visible to this workspace.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </DataTable>

            {data.breakdown?.length ? (
              <section className="bg-white p-4 shadow-sm">
                <h2 className="text-base font-semibold text-stone-950">
                  Users by role
                </h2>
                <dl className="mt-3 grid gap-2">
                  {data.breakdown.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between border-b border-stone-100 py-2 text-sm"
                    >
                      <dt className="text-stone-700">{item.label}</dt>
                      <dd className="font-semibold text-stone-950">
                        {item.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}
          </div>
        </>
      ) : null}
    </AppShell>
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
  if (
    status.includes("ACTIVE") ||
    status.includes("ACCEPTED") ||
    status.includes("PUBLISHED") ||
    status.includes("COMPLETED")
  ) {
    return "green";
  }
  if (
    status.includes("FAILED") ||
    status.includes("REJECTED") ||
    status.includes("INACTIVE") ||
    status.includes("OVERDUE")
  ) {
    return "red";
  }
  if (status.includes("REVIEW") || status.includes("REVISION")) return "blue";
  return "neutral";
}
