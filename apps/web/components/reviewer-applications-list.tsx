"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { AppShell } from "./app-shell";
import { useAuth } from "../lib/auth";

type ReviewerApplicationStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "MORE_INFORMATION_REQUIRED"
  | "APPROVED"
  | "REJECTED"
  | "WITHDRAWN";

type ReviewerApplicationRow = {
  journal?: { name: string } | null;
  id: string;
  fullName: string;
  email: string;
  institution: string | null;
  country: string | null;
  academicTitle: string | null;
  status: ReviewerApplicationStatus;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

function formatStatus(status: string) {
  return status
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function statusClass(status: ReviewerApplicationStatus) {
  switch (status) {
    case "APPROVED":
      return "bg-emerald-50 text-emerald-700";
    case "REJECTED":
      return "bg-red-50 text-red-700";
    case "UNDER_REVIEW":
      return "bg-blue-50 text-blue-700";
    case "MORE_INFORMATION_REQUIRED":
      return "bg-amber-50 text-amber-700";
    case "SUBMITTED":
      return "bg-indigo-50 text-indigo-700";
    default:
      return "bg-stone-100 text-stone-700";
  }
}

function formatDate(value: string | null) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => undefined);

  if (!response.ok) {
    if (payload && typeof payload === "object" && "message" in payload) {
      const message = (payload as { message: unknown }).message;

      throw new Error(
        Array.isArray(message)
          ? message.map(String).join(" ")
          : String(message),
      );
    }

    throw new Error("Request failed.");
  }

  return payload as T;
}

export function ReviewerApplicationsList({
  requiredPermission,
}: {
  requiredPermission: string | readonly string[];
}) {
  const { accessToken, authFetch } = useAuth();

  const [applications, setApplications] = useState<ReviewerApplicationRow[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!accessToken) return;

    let cancelled = false;

    async function load() {
      try {
        setLoading(true);
        setError(null);

        const params = new URLSearchParams();

        if (status) {
          params.set("status", status);
        }

        if (search.trim()) {
          params.set("q", search.trim());
        }

        const query = params.toString();

        const response = await authFetch(
          `/reviewer-applications${query ? `?${query}` : ""}`,
        );

        const payload = await parseResponse<ReviewerApplicationRow[]>(response);

        if (!cancelled) {
          setApplications(payload);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load reviewer applications.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [accessToken, authFetch, search, status]);

  const counts = useMemo(() => {
    return {
      total: applications.length,
      submitted: applications.filter(
        (application) => application.status === "SUBMITTED",
      ).length,
      underReview: applications.filter(
        (application) => application.status === "UNDER_REVIEW",
      ).length,
      approved: applications.filter(
        (application) => application.status === "APPROVED",
      ).length,
    };
  }, [applications]);

  return (
    <AppShell
      title="Reviewer applications"
      crumb="Editorial"
      requiredPermission={requiredPermission}
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="Applications" value={counts.total} />
          <Metric label="Submitted" value={counts.submitted} />
          <Metric label="Under review" value={counts.underReview} />
          <Metric label="Approved" value={counts.approved} />
        </div>

        <section className="border border-stone-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-stone-200 p-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-semibold text-stone-950">
                Reviewer candidate queue
              </h2>
              <p className="mt-1 text-sm text-stone-500">
                Evaluate reviewer applications, scholarly profiles, expertise
                and supporting documentation.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <label className="relative">
                <Search
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400"
                />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search applicant..."
                  className="w-full rounded-md border border-stone-300 py-2 pl-9 pr-3 text-sm sm:w-64"
                />
              </label>

              <select
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800"
              >
                <option value="">All statuses</option>
                <option value="SUBMITTED">Submitted</option>
                <option value="UNDER_REVIEW">Under review</option>
                <option value="MORE_INFORMATION_REQUIRED">
                  More information required
                </option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
                <option value="WITHDRAWN">Withdrawn</option>
              </select>
            </div>
          </div>

          {error ? (
            <div className="border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-800">
              {error}
            </div>
          ) : null}

          {loading ? (
            <div className="p-8 text-sm text-stone-500">
              Loading reviewer applications...
            </div>
          ) : applications.length === 0 ? (
            <div className="p-8">
              <p className="font-medium text-stone-900">
                No reviewer applications found.
              </p>
              <p className="mt-1 text-sm text-stone-500">
                New submitted applications will appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-stone-200">
                <thead className="bg-stone-50">
                  <tr>
                    <Header>Applicant</Header>
                    <Header>Institution</Header>
                    <Header>Country</Header>
                    <Header>Status</Header>
                    <Header>Submitted</Header>
                    <th className="px-5 py-3" />
                  </tr>
                </thead>

                <tbody className="divide-y divide-stone-200 bg-white">
                  {applications.map((application) => (
                    <tr key={application.id} className="hover:bg-stone-50">
                      <td className="px-5 py-4">
                        <div className="font-medium text-stone-950">
                          {application.fullName}
                          <span className="block text-xs font-normal text-stone-500">
                            {application.journal?.name ??
                              "Legacy: journal not linked"}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-stone-500">
                          {application.academicTitle
                            ? `${application.academicTitle} · `
                            : ""}
                          {application.email}
                        </div>
                      </td>

                      <td className="px-5 py-4 text-sm text-stone-700">
                        {application.institution || "—"}
                      </td>

                      <td className="px-5 py-4 text-sm text-stone-700">
                        {application.country || "—"}
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(
                            application.status,
                          )}`}
                        >
                          {formatStatus(application.status)}
                        </span>
                      </td>

                      <td className="px-5 py-4 text-sm text-stone-600">
                        {formatDate(application.submittedAt)}
                      </td>

                      <td className="px-5 py-4 text-right">
                        <Link
                          href={`/editor/reviewer-applications/${application.id}`}
                          className="inline-flex items-center gap-1 text-sm font-semibold text-stone-800 hover:text-stone-950"
                        >
                          Review
                          <ArrowRight size={15} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="border border-stone-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
        {label}
      </p>
      <p className="mt-2 text-2xl font-semibold text-stone-950">{value}</p>
    </div>
  );
}

function Header({ children }: { children: React.ReactNode }) {
  return (
    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-stone-500">
      {children}
    </th>
  );
}
