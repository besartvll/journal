"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "../../../../components/app-shell";
import { useAuth } from "../../../../lib/auth";
import { PERMISSIONS } from "@jms/shared";

type Status = "QUEUED" | "SENT" | "FAILED" | "SKIPPED";

type EmailRecord = {
  id: string;
  toEmail: string;
  subject: string;
  emailCategory: string | null;
  status: Status;
  attempts: number;
  failureReason: string | null;
  createdAt: string;
  sentAt: string | null;
};

type DeliveryResponse = {
  statistics: Record<Status, number> & { total: number };
  records: EmailRecord[];
  categories: string[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

const LABELS: Record<Status, string> = {
  QUEUED: "Queued",
  SENT: "Sent",
  FAILED: "Failed",
  SKIPPED: "Skipped",
};

function dateLabel(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function EmailDeliveryPage() {
  const { authFetch } = useAuth();
  const [status, setStatus] = useState<Status | "ALL">("ALL");
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [categoryInput, setCategoryInput] = useState("");
  const [category, setCategory] = useState("");
  const [fromInput, setFromInput] = useState("");
  const [toInput, setToInput] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<DeliveryResponse | null>(null);
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({ page: String(page) });
        if (status !== "ALL") params.set("status", status);
        if (search) params.set("search", search);
        if (category) params.set("category", category);
        if (from) params.set("from", from);
        if (to) params.set("to", to);

        const response = await authFetch(
          `/settings/system/email-delivery?${params.toString()}`,
        );

        if (!response.ok) {
          throw new Error(`Request failed (${response.status})`);
        }

        const result = (await response.json()) as DeliveryResponse;

        if (active) setData(result);
      } catch (err) {
        if (active) {
          setData(null);
          setError(
            err instanceof Error ? err.message : "Unable to load emails.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [authFetch, page, status, search, category, from, to]);

  const selectedEmail =
    data?.records.find((record) => record.id === selectedEmailId) ?? null;

  const summary = [
    { label: "Total emails", value: data?.statistics.total },
    { label: "Sent", value: data?.statistics.SENT },
    { label: "Queued", value: data?.statistics.QUEUED },
    { label: "Failed", value: data?.statistics.FAILED },
    { label: "Skipped", value: data?.statistics.SKIPPED },
  ];

  return (
    <AppShell
      title="Email Delivery Monitor"
      crumb="Platform Administration"
      requiredPermission={PERMISSIONS.settingsManage}
    >
      <div className="space-y-6">
        <div>
          <Link
            href="/admin/settings"
            className="text-sm text-[#08748C] hover:underline"
          >
            ← Back to System Settings
          </Link>
          <h1 className="mt-3 text-2xl font-semibold text-[#042B4A]">
            Email Delivery Monitor
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            Platform-wide email delivery statistics and history.
          </p>
        </div>

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {summary.map((item) => (
            <div
              key={item.label}
              className="rounded border border-stone-200 bg-white p-4"
            >
              <p className="text-xs text-stone-500">{item.label}</p>
              <p className="mt-2 text-2xl font-semibold text-[#042B4A]">
                {loading ? "…" : (item.value ?? "—").toLocaleString()}
              </p>
            </div>
          ))}
        </section>

        <section className="rounded border border-stone-200 bg-white p-5">
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              setSearch(searchInput.trim());
              setCategory(categoryInput.trim());
              setFrom(fromInput);
              setTo(toInput);
            }}
          >
            <div>
              <h2 className="font-semibold text-[#042B4A]">Search emails</h2>
              <p className="mt-1 text-xs text-stone-500">
                Search email delivery records across the platform.
              </p>
            </div>

            <div>
              <label
                htmlFor="email-search"
                className="mb-1 block text-sm font-medium text-stone-700"
              >
                Recipient email or subject
              </label>
              <input
                id="email-search"
                type="search"
                value={searchInput}
                maxLength={200}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search emails by recipient or subject"
                className="w-full rounded border border-stone-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#08748C]"
              />
            </div>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <div>
                <label
                  htmlFor="email-status"
                  className="mb-1 block text-sm font-medium text-stone-700"
                >
                  Status
                </label>
                <select
                  id="email-status"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value as Status | "ALL");
                    setPage(1);
                  }}
                  className="w-full rounded border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="ALL">All statuses</option>
                  {Object.entries(LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="email-category"
                  className="mb-1 block text-sm font-medium text-stone-700"
                >
                  Email category
                </label>
                <select
                  id="email-category"
                  value={categoryInput}
                  onChange={(event) => setCategoryInput(event.target.value)}
                  className="w-full rounded border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">All categories</option>
                  {(data?.categories ?? []).map((value) => (
                    <option key={value} value={value}>
                      {value.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="email-from"
                  className="mb-1 block text-sm font-medium text-stone-700"
                >
                  From date
                </label>
                <input
                  id="email-from"
                  type="date"
                  value={fromInput}
                  onChange={(event) => setFromInput(event.target.value)}
                  className="w-full rounded border border-stone-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="email-to"
                  className="mb-1 block text-sm font-medium text-stone-700"
                >
                  To date
                </label>
                <input
                  id="email-to"
                  type="date"
                  min={fromInput || undefined}
                  value={toInput}
                  onChange={(event) => setToInput(event.target.value)}
                  className="w-full rounded border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setCategoryInput("");
                  setFromInput("");
                  setToInput("");
                  setSearch("");
                  setCategory("");
                  setFrom("");
                  setTo("");
                  setStatus("ALL");
                  setPage(1);
                }}
                className="rounded border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
              >
                Clear filters
              </button>

              <button
                type="submit"
                className="rounded bg-[#042B4A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#123E5C]"
              >
                Search
              </button>
            </div>
          </form>
        </section>
        <section className="overflow-hidden rounded border border-stone-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 p-4">
            <div>
              <h2 className="font-semibold text-[#042B4A]">Delivery history</h2>
              <p className="text-xs text-stone-500">
                Read-only delivery records
              </p>
            </div>
          </div>

          {error && (
            <p role="alert" className="p-4 text-sm text-red-700">
              {error}
            </p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 text-xs text-stone-600">
                <tr>
                  <th className="px-4 py-3">Recipient</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Attempts</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3">Sent</th>
                </tr>
              </thead>
              <tbody>
                {!loading && data?.records.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-stone-500"
                    >
                      No email records found.
                    </td>
                  </tr>
                )}

                {data?.records.map((record) => (
                  <tr key={record.id} className="border-t border-stone-100">
                    <td className="px-4 py-3">{record.toEmail}</td>
                    <td className="max-w-xs px-4 py-3">
                      <button
                        type="button"
                        title={record.subject}
                        onClick={() =>
                          setSelectedEmailId((current) =>
                            current === record.id ? null : record.id,
                          )
                        }
                        className="block max-w-xs truncate text-left font-medium text-[#08748C] hover:underline"
                      >
                        {record.subject}
                      </button>
                      {record.status === "FAILED" && record.failureReason && (
                        <p className="mt-1 text-xs text-red-700">
                          {record.failureReason}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-stone-100 px-2 py-1 text-xs font-medium">
                        {LABELS[record.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3">{record.attempts}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {dateLabel(record.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {dateLabel(record.sentAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {selectedEmail && (
            <div className="space-y-3 border-t border-stone-200 bg-[#F1F6F8] p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-[#042B4A]">
                  Email delivery details
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedEmailId(null)}
                  className="text-sm text-[#08748C] hover:underline"
                >
                  Close
                </button>
              </div>

              <dl className="grid gap-3 text-sm md:grid-cols-2">
                {[
                  ["Recipient", selectedEmail.toEmail],
                  ["Subject", selectedEmail.subject],
                  ["Category", selectedEmail.emailCategory ?? "Not specified"],
                  ["Status", LABELS[selectedEmail.status]],
                  ["Attempts", String(selectedEmail.attempts)],
                  ["Created", dateLabel(selectedEmail.createdAt)],
                  ["Sent", dateLabel(selectedEmail.sentAt)],
                  ["Delivery error", selectedEmail.failureReason ?? "None"],
                ].map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-xs font-medium text-stone-500">
                      {label}
                    </dt>
                    <dd className="mt-1 break-words text-stone-900">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-stone-200 p-4 text-sm">
            <span className="text-stone-500">
              {data ? `${data.pagination.total} matching records` : "—"}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={loading || page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="rounded border border-stone-300 px-3 py-2 disabled:opacity-40"
              >
                Previous
              </button>
              <span>
                Page {page} of {data?.pagination.totalPages || 1}
              </span>
              <button
                type="button"
                disabled={
                  loading || !data || page >= data.pagination.totalPages
                }
                onClick={() => setPage((current) => current + 1)}
                className="rounded border border-stone-300 px-3 py-2 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
