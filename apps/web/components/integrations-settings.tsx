"use client";
import { useCallback, useEffect, useState } from "react";
import { Button, Field } from "@jms/ui";
import { useAuth } from "../lib/auth";

type Config = {
  autoDeposit: boolean;
  environment: "test" | "production";
  registrant: string;
  depositorName: string;
  email: string;
  orcidWrite: boolean;
  autoSince: string | null;
};
type Journal = {
  id: string;
  name: string;
  shortName: string;
  doiEnabled: boolean;
  prefix: string;
  suffixPattern: string;
  issn: string | null;
  eIssn: string | null;
};
type Task = {
  id: string;
  title: string;
  doi: string;
  provider: string;
  environment: string;
  status: string;
  attempts: number;
  lastError: string | null;
  batchId: string | null;
  createdAt: string;
  nextAttemptAt: string;
};
type Dashboard = {
  config: Config;
  credentials: {
    crossrefConfigured: boolean;
    orcidConfigured: boolean;
    orcidMemberApi: boolean;
    orcidEnvironment: string;
  };
  journals: Journal[];
  tasks: Task[];
};
async function json<T>(response: Response): Promise<T> {
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      Array.isArray(result.message)
        ? result.message.join(" ")
        : (result.message ?? `HTTP ${response.status}`),
    );
  return result as T;
}
export function IntegrationsSettings() {
  const { authFetch } = useAuth();
  const [data, setData] = useState<Dashboard | null>(null),
    [config, setConfig] = useState<Config | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [checks, setChecks] = useState<
    Array<{ name: string; reachable: boolean; message: string }>
  >([]);
  const [preview, setPreview] = useState("");
  const load = useCallback(async () => {
    const d = await json<Dashboard>(await authFetch("/integrations/system"));
    setData(d);
    return d;
  }, [authFetch]);
  useEffect(() => {
    let active = true;
    void load()
      .then((d) => {
        if (active) setConfig(d.config);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [load]);
  async function action(fn: () => Promise<string>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setNotice(await fn());
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }
  if (!data || !config)
    return <p role="status">{error || "Loading integration settings..."}</p>;
  const edit = (key: keyof Config, value: string | boolean) =>
    setConfig({ ...config, [key]: value });
  return (
    <div className="space-y-6">
      <section className="border border-stone-200 bg-white p-5">
        <h2 className="text-xl font-semibold">Publication integrations</h2>
        <p className="mt-2 text-sm text-stone-600">
          Published articles are sent to Crossref in the background. Publishing
          an issue includes its already published articles. Drafts and
          unapproved proofs are never published by this integration.
        </p>
        <p className="mt-2 text-sm text-stone-600">
          Volume metadata is included through the article's issue. To
          synchronize existing publications, use the journal action below; it
          does not create a separate volume DOI.
        </p>
        <form
          className="mt-5 grid gap-4 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void action(async () => {
              if (
                config.environment === "production" &&
                config.autoDeposit &&
                !window.confirm(
                  "Enable real Crossref deposits? Published metadata will be sent using the production account.",
                )
              )
                return "No changes saved.";
              const { autoSince, ...payload } = config;
              const c = await json<Config>(
                await authFetch("/integrations/system", {
                  method: "PUT",
                  body: JSON.stringify(payload),
                }),
              );
              setConfig(c);
              return "Integration settings saved.";
            });
          }}
        >
          <Field label="Crossref environment">
            <select
              value={config.environment}
              onChange={(e) => edit("environment", e.target.value)}
            >
              <option value="test">Test (sandbox)</option>
              <option value="production">
                Production (real registrations)
              </option>
            </select>
          </Field>
          <Field label="Registrant">
            <input
              required
              maxLength={255}
              value={config.registrant}
              onChange={(e) => edit("registrant", e.target.value)}
            />
          </Field>
          <Field label="Depositor name">
            <input
              required
              maxLength={255}
              value={config.depositorName}
              onChange={(e) => edit("depositorName", e.target.value)}
            />
          </Field>
          <Field label="Deposit notification email">
            <input
              required
              type="email"
              maxLength={254}
              value={config.email}
              onChange={(e) => edit("email", e.target.value)}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={config.autoDeposit}
              onChange={(e) => edit("autoDeposit", e.target.checked)}
            />
            Automatically synchronize after publication
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={config.orcidWrite}
              onChange={(e) => edit("orcidWrite", e.target.checked)}
            />
            Update consenting authors' ORCID works after Crossref confirmation
          </label>
          <p className="text-xs text-stone-600 md:col-span-2">
            Crossref registration credentials:{" "}
            {data.credentials.crossrefConfigured
              ? "Configured"
              : "Missing for the saved environment"}
            . ORCID OAuth:{" "}
            {data.credentials.orcidConfigured ? "Configured" : "Missing"}. ORCID
            Member API/encryption:{" "}
            {data.credentials.orcidMemberApi ? "Configured" : "Not configured"}{" "}
            ({data.credentials.orcidEnvironment}). Credentials are configured on
            the API server and are never returned to this page.
          </p>
          <p className="text-xs text-stone-600 md:col-span-2">
            Automatic reconciliation starts with new publications and later
            article edits after activation. Previously captured blocked tasks
            remain visible. Changing environment does not move earlier tasks
            between sandbox and production.
          </p>
          <div className="flex flex-wrap gap-3 md:col-span-2">
            <Button disabled={busy}>Save integration settings</Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void action(async () => {
                  const r = await json<{ results: typeof checks }>(
                    await authFetch("/integrations/system/check", {
                      method: "POST",
                    }),
                  );
                  setChecks(r.results);
                  return "Connectivity checks completed. These checks do not validate deposit credentials.";
                })
              }
            >
              Check connectivity
            </Button>
          </div>
        </form>
        {checks.map((c) => (
          <p key={c.name} className="mt-2 text-sm">
            {c.name}: {c.reachable ? "Reachable" : "Unavailable"}. {c.message}
          </p>
        ))}
      </section>
      {error ? (
        <p
          role="alert"
          className="border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="border border-stone-200 bg-white p-3 text-sm"
        >
          {notice}
        </p>
      ) : null}
      <section className="border border-stone-200 bg-white p-5">
        <h3 className="font-semibold">Journal DOI configuration</h3>
        <p className="mt-2 text-sm text-stone-600">
          These are the same DOI settings used by publication placement.
          Changing a prefix or pattern does not change DOI values already
          allocated to articles. Confirm prefix ownership with Crossref before
          enabling production.
        </p>
        {data.journals.map((j) => (
          <JournalForm
            key={`${j.id}-${j.prefix}-${j.doiEnabled}-${j.suffixPattern}`}
            journal={j}
            busy={busy}
            save={async (values) => {
              await action(async () => {
                await json(
                  await authFetch(`/integrations/journals/${j.id}/doi`, {
                    method: "PUT",
                    body: JSON.stringify(values),
                  }),
                );
                return "Journal DOI settings saved.";
              });
            }}
            reconcile={() =>
              void action(async () => {
                if (
                  !window.confirm(
                    `Queue published articles from ${j.shortName} in the saved ${data.config.environment} environment? This may submit real deposits when production automation is enabled.`,
                  )
                )
                  return "Synchronization cancelled.";
                const r = await json<{ articles: number }>(
                  await authFetch(`/integrations/journals/${j.id}/reconcile`, {
                    method: "POST",
                    body: "{}",
                  }),
                );
                return `${r.articles} published articles inspected; unchanged metadata is not duplicated.`;
              })
            }
          />
        ))}
      </section>
      <section className="border border-stone-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-semibold">
            Delivery monitor (latest 100 requests)
          </h3>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void action(async () => "Monitor refreshed.")}
          >
            Refresh
          </Button>
        </div>
        <p className="mt-2 text-sm text-stone-600">
          Submitted means awaiting Crossref's final log. Succeeded confirms
          registration or update; Warning requires review. Blocked requests need
          configuration, metadata or author permission. Uncertain uploads are
          polled before any resubmission.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b">
                <th className="p-2">Article / DOI</th>
                <th className="p-2">Service</th>
                <th className="p-2">Status</th>
                <th className="p-2">Details</th>
                <th className="p-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {data.tasks.map((t) => (
                <tr key={t.id} className="border-b align-top">
                  <td className="p-2">
                    <p>{t.title}</p>
                    <p className="mt-1 text-xs">{t.doi || "No DOI"}</p>
                  </td>
                  <td className="p-2">
                    {t.provider}
                    <p className="text-xs">{t.environment}</p>
                  </td>
                  <td className="p-2">
                    {t.status}
                    <p className="text-xs">Attempts: {t.attempts}</p>
                  </td>
                  <td className="max-w-sm break-words p-2 text-xs">
                    {t.lastError || "—"}
                    {t.batchId ? (
                      <p className="mt-1">Batch: {t.batchId}</p>
                    ) : null}
                  </td>
                  <td className="p-2">
                    <div className="grid gap-2">
                      {["BLOCKED", "FAILED"].includes(t.status) ? (
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() =>
                            void action(async () => {
                              if (
                                !window.confirm(
                                  `Retry ${t.provider} task in the ${t.environment} environment? Uncertain Crossref submissions will be polled before any new upload.`,
                                )
                              )
                                return "Retry cancelled.";
                              await json(
                                await authFetch(
                                  `/integrations/tasks/${t.id}/retry`,
                                  {
                                    method: "POST",
                                    body: JSON.stringify({ confirm: true }),
                                  },
                                ),
                              );
                              return "Request scheduled for retry.";
                            })
                          }
                        >
                          Retry
                        </Button>
                      ) : null}
                      {t.provider === "CROSSREF" ? (
                        <Button
                          variant="ghost"
                          disabled={busy}
                          onClick={() =>
                            void action(async () => {
                              const r = await json<{ xml: string }>(
                                await authFetch(
                                  `/integrations/tasks/${t.id}/xml`,
                                ),
                              );
                              setPreview(r.xml);
                              return "Deposit preview opened below. No request was sent to Crossref.";
                            })
                          }
                        >
                          Preview XML
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.tasks.length === 0 ? (
            <p className="py-5 text-sm text-stone-500">
              No publication integration requests have been recorded.
            </p>
          ) : null}
        </div>
        {preview ? (
          <details open className="mt-5">
            <summary>Deposit XML preview</summary>
            <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-all bg-stone-50 p-3 text-xs">
              {preview}
            </pre>
          </details>
        ) : null}
      </section>
      <section className="border border-stone-200 bg-white p-5 text-sm">
        <h3 className="font-semibold">ORCID and Crossref profile import</h3>
        <p className="mt-2">
          Authors can connect ORCID and import existing Crossref publications
          from{" "}
          <a className="text-[var(--brand-accent)] underline" href="/profile">
            My Profile
          </a>
          . ORCID identity verification alone does not allow adding works.
          Member API write permission is requested only when the administrator
          enables it; each author must authorize it.
        </p>
      </section>
    </div>
  );
}
function JournalForm({
  journal,
  busy,
  save,
  reconcile,
}: {
  journal: Journal;
  busy: boolean;
  save: (v: {
    enabled: boolean;
    prefix: string;
    suffixPattern: string;
  }) => Promise<void>;
  reconcile: () => void;
}) {
  const [enabled, setEnabled] = useState(journal.doiEnabled),
    [prefix, setPrefix] = useState(journal.prefix),
    [suffixPattern, setSuffix] = useState(journal.suffixPattern);
  return (
    <form
      className="mt-5 border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save({ enabled, prefix, suffixPattern });
      }}
    >
      <h4 className="font-medium">
        {journal.shortName} — {journal.name}
      </h4>
      <p className="mt-1 text-xs text-stone-500">
        ISSN: {journal.issn || "Missing"}; eISSN: {journal.eIssn || "Missing"}.
        Journal identity is maintained in Journal Administration.
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <Field label="DOI prefix">
          <input
            value={prefix}
            onChange={(e) => setPrefix(e.target.value)}
            placeholder="10.xxxx"
          />
        </Field>
        <Field label="Suffix pattern">
          <input
            required
            value={suffixPattern}
            onChange={(e) => setSuffix(e.target.value)}
          />
        </Field>
      </div>
      <label className="my-3 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        Enable DOI allocation for this journal
      </label>
      <div className="flex flex-wrap gap-3">
        <Button disabled={busy}>Save DOI settings</Button>
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={reconcile}
        >
          Synchronize published articles
        </Button>
      </div>
    </form>
  );
}
