"use client";

import { useEffect, useState } from "react";
import { PERMISSIONS } from "@jms/shared";
import { AppShell } from "../../../../../components/app-shell";
import { useAuth } from "../../../../../lib/auth";

type Entry = {
  id: string;
  name: string;
  category: string;
  declaredType: string | null;
  communicationType: string;
  status: "IMPLEMENTED" | "DECLARED_UNVERIFIED";
  recipient: string;
  purpose: string;
  process: string;
  source: string;
  limitation: string;
  preview?: {
    subject: string;
    text: string;
    html: string;
    htmlKind: string;
    basis: string;
  } | null;
};

function isolatedDocument(html: string): string {
  // Only trusted, source-defined catalog renderings enter this frame.
  // This is not a general-purpose sanitizer for arbitrary production HTML.
  const withoutLinks = html.replace(/\s+href="[^"]*"/g, "");
  const policy =
    "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; font-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'";
  const guard = `<meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer">`;
  return withoutLinks.includes("<head>")
    ? withoutLinks.replace("<head>", `<head>${guard}`)
    : `<!doctype html><html><head>${guard}</head><body>${withoutLinks}</body></html>`;
}

export default function EmailTemplatesPage() {
  const { user, loading: authLoading, authFetch, hasPermission } = useAuth();
  const allowed =
    user?.activeRoleKey === "SYSTEM_ADMINISTRATOR" &&
    hasPermission(PERMISSIONS.settingsManage);

  const [items, setItems] = useState<Entry[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Entry | null>(null);
  const [format, setFormat] = useState<"HTML" | "TEXT">("HTML");
  const [busy, setBusy] = useState(false);
  const [detailBusy, setDetailBusy] = useState(false);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    setItems([]);
    setDetail(null);
    setSelectedId(null);
    setError("");
    if (!allowed || authLoading) return;
    let active = true;
    const controller = new AbortController();
    setBusy(true);
    const timer = setTimeout(() => {
      const query = new URLSearchParams();
      if (search.trim()) query.set("search", search.trim());
      if (category) query.set("category", category);
      void (async () => {
        try {
          const response = await authFetch(
            `/settings/system/email-templates?${query}`,
            { signal: controller.signal, cache: "no-store" },
          );
          if (!response.ok)
            throw new Error(`Unable to load catalog (${response.status}).`);
          const payload = await response.json();
          if (
            !Array.isArray(payload.items) ||
            !Array.isArray(payload.categories)
          ) {
            throw new Error("Unexpected catalog response.");
          }
          if (active) {
            setItems(payload.items);
            setCategories(payload.categories);
          }
        } catch (err) {
          if (active)
            setError(
              err instanceof Error ? err.message : "Unable to load catalog.",
            );
        } finally {
          if (active) setBusy(false);
        }
      })();
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [allowed, authLoading, authFetch, search, category, retry]);

  useEffect(() => {
    setDetail(null);
    setDetailError("");
    if (!allowed || !selectedId) return;
    let active = true;
    const controller = new AbortController();
    setDetailBusy(true);
    void (async () => {
      try {
        const response = await authFetch(
          `/settings/system/email-templates/${encodeURIComponent(selectedId)}`,
          { signal: controller.signal, cache: "no-store" },
        );
        if (!response.ok)
          throw new Error(`Unable to load entry (${response.status}).`);
        const payload = await response.json();
        if (active) {
          setDetail(payload);
          setFormat("HTML");
        }
      } catch (err) {
        if (active)
          setDetailError(
            err instanceof Error ? err.message : "Unable to load entry.",
          );
      } finally {
        if (active) setDetailBusy(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [allowed, selectedId, authFetch]);

  return (
    <AppShell
      title="Email Templates"
      crumb="System Settings"
      requiredPermission={PERMISSIONS.settingsManage}
    >
      {authLoading ? (
        <p>Loading session...</p>
      ) : !allowed ? (
        <p role="alert">
          The active System Administrator workspace is required.
        </p>
      ) : (
        <div className="mx-auto max-w-7xl space-y-6 text-[#17212B]">
          <header className="border-b border-[#DCE3E8] pb-5">
            <a
              href="/admin/settings"
              className="text-sm text-[#08748C] hover:underline"
            >
              System Settings
            </a>
            <h2 className="mt-3 text-2xl font-semibold text-[#042B4A]">
              Email Templates
            </h2>
            <p className="mt-2 text-sm text-[#5D6974]">
              Read-only library of verified system communications and declared
              communication types.
            </p>
            <p className="mt-2 text-xs text-[#5D6974]">
              Preview values are placeholders. Availability in source does not
              prove successful delivery.
            </p>
          </header>

          <section className="flex flex-wrap items-end gap-4 rounded border border-[#DCE3E8] bg-white p-4">
            <label className="min-w-60 flex-1 text-sm font-medium">
              Search
              <input
                value={search}
                maxLength={200}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name or communication type"
                className="mt-2 block w-full rounded border border-[#DCE3E8] px-3 py-2 font-normal"
              />
            </label>
            <label className="text-sm font-medium">
              Category
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="mt-2 block rounded border border-[#DCE3E8] px-3 py-2 font-normal"
              >
                <option value="">All categories</option>
                {categories.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setCategory("");
              }}
              className="rounded border border-[#DCE3E8] px-4 py-2 text-sm"
            >
              Clear filters
            </button>
            <a
              href="/admin/settings/email"
              className="px-2 py-2 text-sm text-[#08748C] hover:underline"
            >
              Delivery monitor
            </a>
          </section>

          {error && (
            <div
              role="alert"
              className="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              {error}
              <button
                type="button"
                onClick={() => setRetry((value) => value + 1)}
                className="ml-4 underline"
              >
                Retry
              </button>
            </div>
          )}

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,0.85fr)_minmax(0,1.5fr)]">
            <section
              aria-label="Communication catalog"
              className="rounded border border-[#DCE3E8] bg-white"
            >
              <div className="border-b border-[#DCE3E8] p-4 text-sm font-semibold">
                {busy
                  ? "Loading catalog..."
                  : `${items.length} catalog entries`}
              </div>
              {!busy && !error && items.length === 0 && (
                <p className="p-5 text-sm">No matching entries.</p>
              )}
              <div className="max-h-[780px] overflow-y-auto">
                {items.map((entry) => (
                  <button
                    type="button"
                    key={entry.id}
                    aria-pressed={selectedId === entry.id}
                    onClick={() => setSelectedId(entry.id)}
                    className={`block w-full border-b border-[#DCE3E8] p-4 text-left hover:bg-[#F1F6F8] ${selectedId === entry.id ? "bg-[#F1F6F8]" : ""}`}
                  >
                    <span className="block text-sm font-semibold text-[#042B4A]">
                      {entry.name}
                    </span>
                    <span className="mt-1 block break-all text-xs text-[#5D6974]">
                      {entry.communicationType.replace(/_/g, " - ")}
                    </span>
                    <span className="mt-3 block text-xs">
                      {entry.category} -{" "}
                      {entry.status === "IMPLEMENTED"
                        ? "Implemented"
                        : "Declared - implementation unverified"}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section
              aria-label="Communication details"
              className="min-w-0 rounded border border-[#DCE3E8] bg-white p-5"
            >
              {!selectedId && (
                <p className="text-sm text-[#5D6974]">
                  Select a communication to inspect its purpose and preview.
                </p>
              )}
              {selectedId && detailBusy && (
                <p role="status" className="text-sm">
                  Loading entry...
                </p>
              )}
              {detailError && (
                <p role="alert" className="text-sm text-red-800">
                  {detailError}
                </p>
              )}
              {detail && (
                <>
                  <h3 className="text-xl font-semibold text-[#042B4A]">
                    {detail.name}
                  </h3>
                  <dl className="mt-5 space-y-3 text-sm">
                    {[
                      ["Purpose", detail.purpose],
                      ["Recipient", detail.recipient],
                      ["Process", detail.process],
                      [
                        "Communication type",
                        detail.communicationType.replace(/_/g, " - "),
                      ],
                      [
                        "Declared type",
                        detail.declaredType?.replace(/_/g, " - ") ??
                          "No mapped declaration",
                      ],
                      ["Source", detail.source],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="font-semibold">{label}</dt>
                        <dd className="mt-1 break-words text-[#5D6974]">
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {detail.limitation && (
                    <p className="mt-5 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                      {detail.limitation}
                    </p>
                  )}
                  {detail.preview ? (
                    <>
                      <div className="mt-6 border-t border-[#DCE3E8] pt-5">
                        <h4 className="font-semibold">Preview</h4>
                        <p className="mt-2 text-xs text-[#5D6974]">
                          {detail.preview.basis}
                        </p>
                        <p className="mt-2 text-xs text-[#5D6974]">
                          {detail.preview.htmlKind === "SHARED_TEMPLATE"
                            ? "Existing shared HTML renderer"
                            : "HTML generated from Plain Text by the existing delivery pattern"}
                        </p>
                        <p className="mt-4 break-words text-sm">
                          <strong>Subject:</strong> {detail.preview.subject}
                        </p>
                        <div className="my-4 flex gap-2">
                          {(["HTML", "TEXT"] as const).map((value) => (
                            <button
                              key={value}
                              type="button"
                              aria-pressed={format === value}
                              onClick={() => setFormat(value)}
                              className={`rounded border px-4 py-2 text-sm ${format === value ? "border-[#042B4A] bg-[#042B4A] text-white" : "border-[#DCE3E8]"}`}
                            >
                              {value === "TEXT" ? "Plain Text" : "HTML"}
                            </button>
                          ))}
                        </div>
                        {format === "HTML" ? (
                          <iframe
                            key={detail.id}
                            title={`${detail.name} HTML preview`}
                            sandbox=""
                            referrerPolicy="no-referrer"
                            srcDoc={isolatedDocument(detail.preview.html)}
                            className="h-[650px] w-full rounded border border-[#DCE3E8]"
                          />
                        ) : (
                          <pre className="max-h-[650px] overflow-auto whitespace-pre-wrap break-words rounded border border-[#DCE3E8] bg-[#F5F7F8] p-4 text-sm leading-6">
                            {detail.preview.text}
                          </pre>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="mt-6 border-t border-[#DCE3E8] pt-4 text-sm text-[#5D6974]">
                      Preview unavailable. No illustrative email has been
                      substituted.
                    </p>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
