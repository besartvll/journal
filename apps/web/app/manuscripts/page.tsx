import { Filter, Plus } from "lucide-react";
import Link from "next/link";
import { Button, StatusBadge } from "@jms/ui";
import { AppShell, DataTable } from "../../components/app-shell";

const rows = [
  [
    "26-JEA-0001",
    "Digital Trade Openness and Small Economy Growth",
    "Research Article",
    "Under Review",
    "2026-07-01",
  ],
  [
    "26-JEA-0002",
    "Inflation Persistence in Western Balkans",
    "Research Article",
    "Awaiting Editorial Decision",
    "2026-07-04",
  ],
  [
    "26-JEA-0003",
    "Banking Competition and SME Credit",
    "Review Article",
    "Administrative Check",
    "2026-07-12",
  ],
];

export default function ManuscriptsPage() {
  return (
    <AppShell title="Manuscript register" crumb="Editorial">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <input
            className="w-80"
            aria-label="Search manuscript register"
            placeholder="Search by ID, title, author, DOI"
          />
          <Button variant="secondary">
            <Filter size={16} /> Filters
          </Button>
        </div>
        <Link href="/manuscripts/new">
          <Button>
            <Plus size={16} /> New submission
          </Button>
        </Link>
      </div>
      <DataTable>
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs uppercase text-stone-500">
            <tr>
              <th className="px-4 py-3">Manuscript ID</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Article type</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Submitted</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row[0]} className="border-t border-stone-100">
                <td className="px-4 py-3 font-semibold text-moss">{row[0]}</td>
                <td className="px-4 py-3">{row[1]}</td>
                <td className="px-4 py-3 text-stone-600">{row[2]}</td>
                <td className="px-4 py-3">
                  <StatusBadge
                    tone={row[3] === "Under Review" ? "blue" : "neutral"}
                  >
                    {row[3]}
                  </StatusBadge>
                </td>
                <td className="px-4 py-3 text-stone-600">{row[4]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
    </AppShell>
  );
}
