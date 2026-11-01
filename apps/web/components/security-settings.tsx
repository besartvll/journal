"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Field } from "@jms/ui";
import { PERMISSIONS } from "@jms/shared";
import { useAuth } from "../lib/auth";
import { AppShell } from "./app-shell";

type Page<T> = { records: T[]; total: number; page: number; pageSize: number };
type Person = { email: string; fullName: string };
type Session = {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  activeRoleKey: string | null;
  user: Person;
};
type Locked = Person & {
  id: string;
  lockedUntil: string;
  failedLoginCount: number;
};
type Event = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
  user: Person | null;
};
type Policy = {
  loginPolicy: { maxAttempts: number; lockMinutes: number };
  passwordPolicy: { minLength: number };
  sessionPolicy: {
    accessTtl: string;
    refreshTtl: string;
    appliesTo: string;
    lastActivityTracked: boolean;
  };
};

export async function settingsResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      Array.isArray(data?.message)
        ? data.message.join(" ")
        : (data?.message ?? `Request failed (${response.status})`),
    );
  return data as T;
}

function Pager({
  page,
  total,
  change,
}: {
  page: number;
  total: number;
  change: (page: number) => void;
}) {
  return (
    <div className="flex items-center gap-3 py-3 text-sm">
      <Button disabled={page === 1} onClick={() => change(page - 1)}>
        Previous
      </Button>
      <span>
        Page {page} · {total} records
      </span>
      <Button disabled={page * 20 >= total} onClick={() => change(page + 1)}>
        Next
      </Button>
    </div>
  );
}

export function SecuritySettings() {
  const { authFetch, activeRole } = useAuth();
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [sessions, setSessions] = useState<Page<Session> | null>(null);
  const [locked, setLocked] = useState<Page<Locked> | null>(null);
  const [history, setHistory] = useState<Page<Event> | null>(null);
  const [sessionPage, setSessionPage] = useState(1);
  const [lockedPage, setLockedPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [action, setAction] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const base = "/settings/system/security";
  const load = useCallback(async () => {
    if (activeRole !== "SYSTEM_ADMINISTRATOR") return;
    try {
      const [p, s, l, h] = await Promise.all([
        authFetch(base).then(settingsResponse<Policy>),
        authFetch(`${base}/sessions?page=${sessionPage}`).then(
          settingsResponse<Page<Session>>,
        ),
        authFetch(`${base}/locked-accounts?page=${lockedPage}`).then(
          settingsResponse<Page<Locked>>,
        ),
        authFetch(
          `${base}/history?page=${historyPage}${action ? `&action=${encodeURIComponent(action)}` : ""}`,
        ).then(settingsResponse<Page<Event>>),
      ]);
      setPolicy(p);
      setSessions(s);
      setLocked(l);
      setHistory(h);
      setError("");
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to load security settings",
      );
    }
  }, [activeRole, authFetch, sessionPage, lockedPage, historyPage, action]);
  useEffect(() => {
    void load();
  }, [load]);

  async function mutate(
    path: string,
    payload: object,
    message: string,
    method = "POST",
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await authFetch(`${base}${path}`, {
        method,
        body: JSON.stringify(payload),
      }).then(settingsResponse);
      setNotice(message);
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Operation failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Security"
      crumb="System Settings"
      requiredPermission={PERMISSIONS.settingsManage}
    >
      {activeRole === "SYSTEM_ADMINISTRATOR" ? (
        <div className="mx-auto max-w-6xl space-y-6">
          <a href="/admin/settings" className="text-moss underline">
            System Settings
          </a>
          {error ? (
            <p role="alert" className="text-red-800">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p role="status" className="text-moss">
              {notice}
            </p>
          ) : null}
          <Button onClick={() => void load()} disabled={busy}>
            Refresh
          </Button>
          {!policy ? (
            <p>Loading security settings…</p>
          ) : (
            <>
              <section className="rounded-xl border bg-white p-5">
                <h2 className="text-lg font-semibold">Login protection</h2>
                <p className="my-2 text-sm">
                  Applies to subsequent failed login attempts. Existing locks
                  retain their expiry. Request rate limits also remain in
                  effect.
                </p>
                <form
                  className="grid gap-4 sm:grid-cols-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void mutate(
                      "/login-policy",
                      policy.loginPolicy,
                      "Login policy saved.",
                      "PUT",
                    );
                  }}
                >
                  <Field label="Maximum failed attempts">
                    <input
                      type="number"
                      min={3}
                      max={20}
                      required
                      value={policy.loginPolicy.maxAttempts}
                      onChange={(e) =>
                        setPolicy({
                          ...policy,
                          loginPolicy: {
                            ...policy.loginPolicy,
                            maxAttempts: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </Field>
                  <Field label="Lock duration (minutes)">
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      required
                      value={policy.loginPolicy.lockMinutes}
                      onChange={(e) =>
                        setPolicy({
                          ...policy,
                          loginPolicy: {
                            ...policy.loginPolicy,
                            lockMinutes: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </Field>
                  <Button type="submit" disabled={busy}>
                    Save login policy
                  </Button>
                </form>
              </section>
              <section className="rounded-xl border bg-white p-5">
                <h2 className="text-lg font-semibold">
                  Password and session policy
                </h2>
                <p className="mt-2 text-sm">
                  Passwords require at least {policy.passwordPolicy.minLength}{" "}
                  characters, including lowercase, uppercase, a number and a
                  symbol. This policy is fixed.
                </p>
                <p className="mt-2 text-sm">
                  Access token: {policy.sessionPolicy.accessTtl}. Refresh
                  session: {policy.sessionPolicy.refreshTtl}. Managed through
                  environment variables; deployment restart required.{" "}
                  {policy.sessionPolicy.appliesTo}
                </p>
                <p className="mt-2 text-sm">
                  Last activity is not recorded for sessions.
                </p>
              </section>
            </>
          )}
          <section className="rounded-xl border bg-white p-5">
            <h2 className="text-lg font-semibold">Active sessions</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-left text-sm [&_td]:px-3 [&_td]:py-3 [&_th]:px-3 [&_th]:py-2">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Created</th>
                    <th>Expires</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions?.records.map((session) => (
                    <tr key={session.id} className="border-t">
                      <td className="py-3">
                        {session.user.fullName}
                        <br />
                        {session.user.email}
                      </td>
                      <td>{new Date(session.createdAt).toLocaleString()}</td>
                      <td>{new Date(session.expiresAt).toLocaleString()}</td>
                      <td>
                        <Button
                          disabled={busy}
                          onClick={() => {
                            if (
                              window.confirm(
                                `Revoke this session for ${session.user.email}? Access stops immediately.`,
                              )
                            )
                              void mutate(
                                `/sessions/${session.id}/revoke`,
                                { confirm: true },
                                "Session revoked.",
                              );
                          }}
                        >
                          Revoke session
                        </Button>
                        <Button
                          disabled={busy}
                          onClick={() => {
                            if (
                              window.confirm(
                                `Revoke ALL sessions for ${session.user.email}? This includes the current session if it belongs to this user.`,
                              )
                            )
                              void mutate(
                                `/users/${session.userId}/revoke-sessions`,
                                { confirm: true },
                                "User sessions revoked.",
                              );
                          }}
                        >
                          Revoke all for user
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {sessions?.total === 0 ? <p>No active sessions.</p> : null}
            <Pager
              page={sessionPage}
              total={sessions?.total ?? 0}
              change={setSessionPage}
            />
          </section>
          <section className="rounded-xl border bg-white p-5">
            <h2 className="text-lg font-semibold">Locked accounts</h2>
            {locked?.records.map((account) => (
              <div
                key={account.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b py-3"
              >
                <span>
                  {account.email} · {account.failedLoginCount} failed attempts ·
                  until {new Date(account.lockedUntil).toLocaleString()}
                </span>
                <Button
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(`Unlock ${account.email}?`))
                      void mutate(
                        `/users/${account.id}/unlock`,
                        { confirm: true },
                        "Account unlocked.",
                      );
                  }}
                >
                  Unlock
                </Button>
              </div>
            ))}
            {locked?.total === 0 ? <p>No locked accounts.</p> : null}
            <Pager
              page={lockedPage}
              total={locked?.total ?? 0}
              change={setLockedPage}
            />
          </section>
          <section className="rounded-xl border bg-white p-5">
            <h2 className="text-lg font-semibold">Security history</h2>
            <Field label="Event filter">
              <select
                value={action}
                onChange={(e) => {
                  setAction(e.target.value);
                  setHistoryPage(1);
                }}
              >
                <option value="">All security events</option>
                {[
                  "auth.failed_login",
                  "auth.account_locked",
                  "auth.account_unlocked",
                  "auth.password_changed",
                  "auth.password_reset",
                  "security.session_revoked",
                  "security.user_sessions_revoked",
                  "security.login_policy_updated",
                  "maintenance.updated",
                ].map((event) => (
                  <option key={event} value={event}>
                    {event}
                  </option>
                ))}
              </select>
            </Field>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-left text-sm [&_td]:px-3 [&_td]:py-3 [&_th]:px-3 [&_th]:py-2">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Event</th>
                    <th>Actor</th>
                    <th>Target</th>
                  </tr>
                </thead>
                <tbody>
                  {history?.records.map((event) => (
                    <tr key={event.id} className="border-t">
                      <td className="py-3">
                        {new Date(event.createdAt).toLocaleString()}
                      </td>
                      <td>{event.action}</td>
                      <td>{event.user?.email ?? "System"}</td>
                      <td>
                        {event.entityType} {event.entityId}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {history?.total === 0 ? <p>No matching security events.</p> : null}
            <Pager
              page={historyPage}
              total={history?.total ?? 0}
              change={setHistoryPage}
            />
          </section>
        </div>
      ) : (
        <p>Only the System Administrator can access security settings.</p>
      )}
    </AppShell>
  );
}
