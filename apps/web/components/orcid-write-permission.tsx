"use client";
import { useEffect, useState } from "react";
import { Button } from "@jms/ui";
import { useAuth } from "../lib/auth";
export function OrcidWritePermission() {
  const { authFetch } = useAuth();
  const [state, setState] = useState<{
      writeEnabled: boolean;
      authorized: boolean;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void authFetch("/integrations/orcid/permission")
      .then(async (r) => {
        if (r.ok && active) setState(await r.json());
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [authFetch]);
  if (!state?.writeEnabled && !state?.authorized) return null;
  async function act(revoke: boolean) {
    setBusy(true);
    setError("");
    try {
      const r = await authFetch(
        revoke ? "/integrations/orcid/permission" : "/auth/orcid/connect",
        revoke ? { method: "DELETE" } : undefined,
      );
      const v = await r.json();
      if (!r.ok) throw new Error(v.message ?? "ORCID request failed.");
      if (revoke) setState((s) => (s ? { ...s, authorized: false } : s));
      else window.location.assign(v.authorizationUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "ORCID request failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="border border-stone-200 bg-white p-5">
      <h3 className="font-semibold">Automatic ORCID publication updates</h3>
      <p className="my-3 text-sm text-stone-600">
        {state?.authorized
          ? "You have authorized ILIRIAS to add or update its published works on your ORCID record. Updates run after Crossref confirms registration."
          : "Authorize ILIRIAS to add or update its published works on your ORCID record. This is optional and separate from verifying your ORCID iD."}
      </p>
      <Button
        disabled={busy}
        variant="secondary"
        onClick={() => void act(Boolean(state?.authorized))}
      >
        {state?.authorized
          ? "Stop automatic ORCID updates"
          : "Authorize ORCID publication updates"}
      </Button>
      {state?.authorized ? (
        <p className="mt-2 text-xs text-stone-500">
          Stopping updates disables this platform's use of the permission. You
          can also revoke access in ORCID's Trusted Parties settings.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
    </section>
  );
}
