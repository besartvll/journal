"use client";

import { useEffect, useState } from "react";
import { useAuth } from "./auth";
import { NAVIGATION } from "./workspaces";

export type NavigationLabels = Record<string, string>;
const CHANGE_EVENT = "ilirias-navigation-labels-changed";

export function parseNavigationLabels(payload: unknown): NavigationLabels {
  const value = (payload as { labels?: unknown } | null)?.labels;
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const labels: NavigationLabels = {};
  for (const item of NAVIGATION) {
    const label = (value as Record<string, unknown>)[item.id];
    if (
      typeof label === "string" &&
      label.trim() &&
      label.length <= 80 &&
      !Array.from(label).some((character) => {
        const code = character.charCodeAt(0);
        return code <= 31 || (code >= 127 && code <= 159);
      })
    )
      labels[item.id] = label.trim();
  }
  return labels;
}

export function publishNavigationLabels(labels: NavigationLabels) {
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { labels } }));
}

export function useNavigationLabels() {
  const { user, authFetch } = useAuth();
  const [labels, setLabels] = useState<NavigationLabels>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let revision = 0;
    let request = 0;
    setLabels({});
    setLoading(true);
    setError(null);
    if (!user) {
      setLoading(false);
      return;
    }

    async function load() {
      const atRevision = revision;
      const currentRequest = ++request;
      try {
        const response = await authFetch("/settings/navigation-labels");
        if (!response.ok)
          throw new Error(
            `Unable to load navigation labels (${response.status}).`,
          );
        const payload: unknown = await response.json();
        if (active && atRevision === revision && currentRequest === request) {
          setLabels(parseNavigationLabels(payload));
          setError(null);
        }
      } catch (err) {
        if (active && atRevision === revision && currentRequest === request) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load navigation labels.",
          );
        }
      } finally {
        if (active && currentRequest === request) setLoading(false);
      }
    }
    function changed(event: Event) {
      revision++;
      setLabels(parseNavigationLabels((event as CustomEvent<unknown>).detail));
      setError(null);
      setLoading(false);
    }
    function focused() {
      void load();
    }
    window.addEventListener(CHANGE_EVENT, changed);
    window.addEventListener("focus", focused);
    void load();
    return () => {
      active = false;
      window.removeEventListener(CHANGE_EVENT, changed);
      window.removeEventListener("focus", focused);
    };
  }, [user?.id, authFetch]);

  return { labels, loading, error };
}
