import { AlertTriangle, CheckCircle2, Clock, FileText } from "lucide-react";
import { StatusBadge } from "@jms/ui";
import { AppShell, DataTable, Metric } from "../components/app-shell";

const manuscripts = [
  [
    "26-JEA-0001",
    "Digital Trade Openness and Small Economy Growth",
    "Under Review",
    "Due Soon",
    "Mira Editor",
  ],
  [
    "26-JEA-0002",
    "Inflation Persistence in Western Balkans",
    "Awaiting Decision",
    "Overdue",
    "Ibrahim Hoxha",
  ],
  [
    "26-JEA-0003",
    "Banking Competition and SME Credit",
    "Administrative Check",
    "On Track",
    "Unassigned",
  ],
];

const alerts = [
  {
    icon: AlertTriangle,
    title: "Invitation response overdue",
    body: "REV02 has not responded for 3 days",
    tone: "red",
  },
  {
    icon: Clock,
    title: "Revision due soon",
    body: "26-JEA-0004 is due in 4 days",
    tone: "yellow",
  },
  {
    icon: CheckCircle2,
    title: "Review received",
    body: "REV01 submitted a complete report",
    tone: "green",
  },
  {
    icon: FileText,
    title: "Decision draft",
    body: "Minor revision letter needs approval",
    tone: "neutral",
  },
] as const;

export default function DashboardPage() {
  return (
    <AppShell title="Editorial dashboard">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="New submissions"
          value="18"
          detail="6 need initial check"
        />
        <Metric
          label="Reviews due soon"
          value="12"
          detail="Next seven calendar days"
          tone="yellow"
        />
        <Metric
          label="Overdue reviews"
          value="7"
          detail="Oldest is 14 days overdue"
          tone="red"
        />
        <Metric
          label="Ready for production"
          value="5"
          detail="Accepted manuscripts"
          tone="green"
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_360px]">
        <DataTable>
          <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
            <h2 className="text-base font-semibold text-stone-950">
              Manuscript register
            </h2>
            <StatusBadge tone="blue">Live queue</StatusBadge>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="bg-stone-50 text-xs uppercase text-stone-500">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Deadline</th>
                <th className="px-4 py-3">Editor</th>
              </tr>
            </thead>
            <tbody>
              {manuscripts.map((row) => (
                <tr key={row[0]} className="border-t border-stone-100">
                  <td className="px-4 py-3 font-semibold text-moss">
                    {row[0]}
                  </td>
                  <td className="px-4 py-3 text-stone-900">{row[1]}</td>
                  <td className="px-4 py-3">
                    <StatusBadge>{row[2]}</StatusBadge>
                  </td>
                  <td className="px-4 py-3">
                    {row[3] === "Overdue" ? (
                      <StatusBadge tone="red">Overdue</StatusBadge>
                    ) : (
                      <StatusBadge tone="yellow">{row[3]}</StatusBadge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-stone-700">{row[4]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTable>

        <section className="grid gap-4">
          {alerts.map(({ icon: Icon, title, body, tone }) => (
            <div key={title} className="flex gap-3 bg-white p-4 shadow-sm">
              <Icon
                className={
                  tone === "red"
                    ? "text-red-700"
                    : tone === "yellow"
                      ? "text-amber-600"
                      : tone === "green"
                        ? "text-emerald-700"
                        : "text-stone-500"
                }
                size={20}
              />
              <div>
                <p className="font-medium text-stone-950">{title}</p>
                <p className="text-sm text-stone-600">{body}</p>
              </div>
            </div>
          ))}
        </section>
      </div>
    </AppShell>
  );
}
