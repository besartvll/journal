"use client";
import { useCallback, useEffect, useState } from "react";
import { Button, Field } from "@jms/ui";
import { PERMISSIONS } from "@jms/shared";
import { useAuth } from "../lib/auth";
import { AppShell } from "./app-shell";
import { settingsResponse } from "./security-settings";

type Mode = { enabled: boolean; message: string };
type FailedJob = {
  id: string;
  name: string;
  attemptsMade: number;
  timestamp: number;
};
type Health = {
  checkedAt: string;
  api: { status: string };
  postgres: { status: string };
  redis: { status: string };
  minio: { status: string };
  queues: Array<{
    name: string;
    status: string;
    counts?: Record<string, number>;
    connectedWorkers?: number;
  }>;
  integrationTasks: { status: string; counts: Record<string, number> };
  integrationWorker: {
    status: string;
    busy: boolean;
    lastCycleCompletedAt: string | null;
  };
  workerNote: string;
  backup: { status: string; message: string };
};

export function MaintenanceSettings() {
  const { authFetch, activeRole } = useAuth();
  const [mode, setMode] = useState<Mode | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [failedJobs, setFailedJobs] = useState<FailedJob[]>([]);
  const base = "/settings/system/maintenance";
  const load = useCallback(async () => {
    if (activeRole !== "SYSTEM_ADMINISTRATOR") return;
    try {
      const [m, h] = await Promise.all([
        authFetch(base).then(settingsResponse<Mode>),
        authFetch(`${base}/services`).then(settingsResponse<Health>),
      ]);
      setMode(m);
      setHealth(h);
      setError("");
      const jobs = await authFetch(`${base}/publication-jobs`).then(
        settingsResponse<{ records: FailedJob[] }>,
      );
      setFailedJobs(jobs.records);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to load maintenance settings",
      );
    }
  }, [activeRole, authFetch]);
  useEffect(() => {
    void load();
  }, [load]);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (
      !mode ||
      busy ||
      !window.confirm(
        `${mode.enabled ? "Enable" : "Disable"} maintenance mode? Scheduled jobs and queues will continue running.`,
      )
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await authFetch(base, {
        method: "PUT",
        body: JSON.stringify({ ...mode, confirm: true }),
      }).then(settingsResponse);
      setNotice("Maintenance settings saved.");
      await load();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to save maintenance settings",
      );
    } finally {
      setBusy(false);
    }
  }
  async function retry(job: FailedJob) {
    if (
      busy ||
      !window.confirm(
        `Retry issue publication job ${job.id}? Completed publications are not repeated.`,
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await authFetch(`${base}/publication-jobs/${job.id}/retry`, {
        method: "POST",
        body: JSON.stringify({ confirm: true }),
      }).then(settingsResponse);
      setNotice("Publication retry requested.");
      await load();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unable to retry publication",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <AppShell
      title="Maintenance"
      crumb="System Settings"
      requiredPermission={PERMISSIONS.settingsManage}
    >
      {activeRole === "SYSTEM_ADMINISTRATOR" ? (
        <div className="mx-auto max-w-5xl space-y-6">
          <a href="/admin/settings" className="text-moss underline">
            System Settings
          </a>
          {error ? (
            <p role="alert" className="text-red-800">
              {error}
            </p>
          ) : null}
          {notice ? <p role="status">{notice}</p> : null}
          <Button disabled={busy} onClick={() => void load()}>
            Refresh status
          </Button>
          {!mode ? (
            <p>Loading maintenance settings…</p>
          ) : (
            <form
              onSubmit={(event) => void save(event)}
              className="space-y-4 rounded-xl border bg-white p-5"
            >
              <h2 className="text-lg font-semibold">Maintenance mode</h2>
              <label className="flex gap-3">
                <input
                  type="checkbox"
                  checked={mode.enabled}
                  onChange={(e) =>
                    setMode({ ...mode, enabled: e.target.checked })
                  }
                />
                Restrict ordinary users
              </label>
              <Field label="Message for users">
                <textarea
                  required
                  maxLength={500}
                  value={mode.message}
                  onChange={(e) =>
                    setMode({ ...mode, message: e.target.value })
                  }
                />
              </Field>
              <p className="text-sm">
                Authentication, health checks and the System Administrator
                workspace remain available. Pending and scheduled jobs continue
                running. This mode does not create a backup or pause external
                integrations.
              </p>
              <Button type="submit" disabled={busy}>
                Save maintenance mode
              </Button>
            </form>
          )}
          {health ? (
            <>
              <section className="rounded-xl border bg-white p-5">
                <h2 className="text-lg font-semibold">
                  Publication integration worker
                </h2>
                <p className="my-2">
                  {health.integrationWorker.status}
                  {health.integrationWorker.busy ? " · Processing tasks" : ""}
                </p>
                <p className="text-sm">
                  Last completed cycle:{" "}
                  {health.integrationWorker.lastCycleCompletedAt
                    ? new Date(
                        health.integrationWorker.lastCycleCompletedAt,
                      ).toLocaleString()
                    : "Not observed yet"}
                  . Durable task monitor: {health.integrationTasks.status}.
                </p>
                <dl className="mt-3 flex flex-wrap gap-4">
                  {Object.entries(health.integrationTasks.counts).map(
                    ([status, count]) => (
                      <div key={status}>
                        <dt>{status}</dt>
                        <dd>{count}</dd>
                      </div>
                    ),
                  )}
                </dl>
              </section>
              <section className="rounded-xl border bg-white p-5">
                <h2 className="text-lg font-semibold">Service checks</h2>
                <p className="my-2 text-sm">
                  Checked: {new Date(health.checkedAt).toLocaleString()}.
                  Unavailable includes checks that time out.
                </p>
                <dl className="grid gap-3 sm:grid-cols-4">
                  {(["api", "postgres", "redis", "minio"] as const).map(
                    (name) => (
                      <div key={name}>
                        <dt className="font-semibold">{name.toUpperCase()}</dt>
                        <dd>{health[name].status}</dd>
                      </div>
                    ),
                  )}
                </dl>
              </section>
              <section className="rounded-xl border bg-white p-5">
                <h2 className="text-lg font-semibold">
                  Queues and background jobs
                </h2>
                <p className="my-3 text-sm">{health.workerNote}</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr>
                        <th>Queue</th>
                        <th>Workers</th>
                        <th>Waiting</th>
                        <th>Active</th>
                        <th>Failed</th>
                        <th>Delayed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {health.queues.map((queue) => (
                        <tr key={queue.name} className="border-t">
                          <td className="py-3">{queue.name}</td>
                          <td>
                            {queue.status} ({queue.connectedWorkers ?? "?"})
                          </td>
                          {["waiting", "active", "failed", "delayed"].map(
                            (key) => (
                              <td key={key}>
                                {queue.counts?.[key] ?? "Unavailable"}
                              </td>
                            ),
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="my-3 text-sm">
                  Email retries are not offered here: an SMTP acknowledgement
                  can be lost after delivery. Use the delivery monitor to
                  investigate before resending.
                </p>
                <div className="flex gap-4">
                  <a
                    className="text-moss underline"
                    href="/admin/settings/email"
                  >
                    Email delivery monitor
                  </a>
                  <a
                    className="text-moss underline"
                    href="/admin/settings/integrations"
                  >
                    Integration tasks and retry
                  </a>
                </div>
              </section>
              <section className="rounded-xl border bg-white p-5">
                <h2 className="text-lg font-semibold">
                  Failed issue publication jobs
                </h2>
                <p className="my-3 text-sm">
                  Latest 20 failed jobs. Retry reuses the same job. Publication
                  and its audit record commit once, even when requests overlap.
                </p>
                {failedJobs.length === 0 ? (
                  <p>No failed publication jobs.</p>
                ) : (
                  failedJobs.map((job) => (
                    <div
                      key={job.id}
                      className="flex flex-wrap items-center justify-between gap-3 border-b py-3"
                    >
                      <span>
                        {job.id} · {job.attemptsMade} attempts
                      </span>
                      <Button disabled={busy} onClick={() => void retry(job)}>
                        Retry publication
                      </Button>
                    </div>
                  ))
                )}
              </section>
              <section className="rounded-xl border bg-white p-5">
                <h2 className="text-lg font-semibold">Backup and recovery</h2>
                <p className="mt-3">
                  {health.backup.status}: {health.backup.message}
                </p>
                <p className="mt-3 text-sm">
                  Back up PostgreSQL, private object storage and deployment
                  configuration together. A successful isolated restore and data
                  checks are required before marking a backup verified. Restore
                  is an operator procedure; it cannot be triggered from this
                  page.
                </p>
              </section>
            </>
          ) : null}
        </div>
      ) : (
        <p>Only the System Administrator can access maintenance settings.</p>
      )}
    </AppShell>
  );
}
