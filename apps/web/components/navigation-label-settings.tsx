"use client";

import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
import { NAVIGATION } from "../lib/workspaces";
import {
  type NavigationLabels,
  parseNavigationLabels,
  publishNavigationLabels,
  useNavigationLabels,
} from "../lib/navigation-labels";

export function NavigationLabelSettings() {
  const { user, authFetch } = useAuth();
  const { labels, loading, error: loadError } = useNavigationLabels();
  const [draft, setDraft] = useState<NavigationLabels>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  useEffect(() => {
    if (!dirty) setDraft(labels);
  }, [labels, dirty]);
  if (user?.activeRoleKey !== "SYSTEM_ADMINISTRATOR") return null;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || saving || loadError) return;
    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      const response = await authFetch("/settings/system/navigation-labels", {
        method: "PUT",
        body: JSON.stringify({
          labels: NAVIGATION.flatMap((item) => {
            const label = draft[item.id]?.trim();
            return label && label !== item.label
              ? [{ id: item.id, label }]
              : [];
          }),
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: unknown;
        } | null;
        throw new Error(
          Array.isArray(body?.message)
            ? body.message.join(" ")
            : typeof body?.message === "string"
              ? body.message
              : `Unable to save labels (${response.status}).`,
        );
      }
      const next = parseNavigationLabels(await response.json());
      publishNavigationLabels(next);
      setDraft(next);
      setDirty(false);
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save labels.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="border border-stone-200 bg-white shadow-sm">
      <div className="border-b border-stone-200 px-5 py-4">
        <h3 className="font-semibold text-stone-950">Navigation labels</h3>
        <p className="mt-1 text-sm text-stone-600">
          Change menu names across workspaces. Leave a field blank to use its
          original name.
        </p>
      </div>
      <form onSubmit={save} className="space-y-5 p-5">
        {loading ? (
          <p className="text-sm text-stone-600">Loading navigation labels...</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {NAVIGATION.map((item) => (
              <div key={item.id}>
                <label
                  htmlFor={`nav-label-${item.id}`}
                  className="block text-sm font-medium text-stone-800"
                >
                  {item.label}
                </label>
                <p className="mt-1 text-xs text-stone-500">
                  {item.group} ·{" "}
                  {item.workspaces
                    .map((role) => role.toLowerCase().replaceAll("_", " "))
                    .join(", ")}
                </p>
                <input
                  id={`nav-label-${item.id}`}
                  maxLength={80}
                  value={draft[item.id] ?? ""}
                  placeholder={item.label}
                  disabled={saving || Boolean(loadError)}
                  onChange={(event) => {
                    setDraft((current) => ({
                      ...current,
                      [item.id]: event.target.value,
                    }));
                    setDirty(true);
                    setSuccess(false);
                  }}
                  className="mt-2 w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
            ))}
          </div>
        )}
        {loadError || error ? (
          <p role="alert" className="text-sm text-red-800">
            {loadError || error}
          </p>
        ) : null}
        {success ? (
          <p role="status" className="text-sm text-emerald-800">
            Navigation labels saved.
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-3 border-t border-stone-200 pt-4">
          <button
            type="button"
            disabled={loading || saving || Boolean(loadError)}
            onClick={() => {
              setDraft({});
              setDirty(true);
              setSuccess(false);
            }}
            className="rounded-md border border-stone-300 px-4 py-2 text-sm disabled:opacity-50"
          >
            Use original names
          </button>
          <button
            type="submit"
            disabled={loading || saving || !dirty || Boolean(loadError)}
            className="rounded-md bg-[var(--brand-primary)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save navigation labels"}
          </button>
        </div>
      </form>
    </section>
  );
}
