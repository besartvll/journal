"use client";

import { Filter } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, StatusBadge } from "@jms/ui";
import { PERMISSIONS } from "@jms/shared";
import { AppShell, DataTable } from "../../../components/app-shell";
import { ErrorNotice, parseResponse } from "../../../components/workflow-queue";
import { useAuth } from "../../../lib/auth";

type ScheduleRow = {
  assignmentId: string;
  manuscriptId: string;
  reviewer: string;
  reviewDueDate: string | null;
  status: string;
  daysRemaining: number | null;
  daysOverdue: number | null;
  reminderCount: number;
};

export default function ReviewSchedulePage() {
  const { authFetch } = useAuth();
  const [rows, setRows] = useState<ScheduleRow[]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  function load(nextStatus = status) {
    setLoading(true);
    setError(null);
    const query = nextStatus ? `?status=${encodeURIComponent(nextStatus)}` : "";
    authFetch(`/review-schedule${query}`)
      .then(parseResponse<ScheduleRow[]>)
      .then(setRows)
      .catch((reason) =>
        setError(
          reason instanceof Error ? reason.message : "Unable to load schedule.",
        ),
      )
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load("");
  }, []);

  return (
    <AppShell
      title="Review schedule"
      crumb="Editor"
      requiredPermission={PERMISSIONS.reviewersInvite}
    >
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <label className="w-56 text-sm font-medium text-stone-700">
          Status
          <select
            className="mt-1"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All statuses</option>
            <option>Awaiting Acceptance</option>
            <option>Invitation Overdue</option>
            <option>Due Soon</option>
            <option>Overdue</option>
            <option>Completed</option>
          </select>
        </label>
        <Button variant="secondary" disabled={loading} onClick={() => load()}>
          <Filter size={16} /> Apply
        </Button>
      </div>
      {error ? <ErrorNotice message={error} /> : null}
      <DataTable>
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs uppercase text-stone-500">
            <tr>
              <th className="px-4 py-3">Assignment</th>
              <th className="px-4 py-3">Manuscript</th>
              <th className="px-4 py-3">Reviewer</th>
              <th className="px-4 py-3">Due date</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Days</th>
              <th className="px-4 py-3">Reminders</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={7}>
                  Loading review schedule...
                </td>
              </tr>
            ) : rows.length ? (
              rows.map((row) => (
                <tr
                  key={row.assignmentId}
                  className="border-t border-stone-100"
                >
                  <td className="px-4 py-3 font-semibold text-moss">
                    {row.assignmentId}
                  </td>
                  <td className="px-4 py-3">{row.manuscriptId}</td>
                  <td className="px-4 py-3">{row.reviewer}</td>
                  <td className="px-4 py-3">
                    {row.reviewDueDate
                      ? new Date(row.reviewDueDate).toLocaleDateString()
                      : "Not set"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={scheduleTone(row.status)}>
                      {row.status}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3">
                    {row.daysOverdue ?? row.daysRemaining ?? "-"}
                  </td>
                  <td className="px-4 py-3">{row.reminderCount}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={7}>
                  No review assignments match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </DataTable>
    </AppShell>
  );
}

function scheduleTone(status: string) {
  if (status.includes("Overdue")) return "red";
  if (status === "Due Soon" || status === "Due Today") return "yellow";
  if (status === "Completed") return "green";
  return "blue";
}
