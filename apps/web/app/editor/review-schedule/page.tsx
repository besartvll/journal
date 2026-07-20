import { CalendarClock, Filter } from "lucide-react";
import { Button, StatusBadge } from "@jms/ui";
import { PERMISSIONS } from "@jms/shared";
import { AppShell, DataTable } from "../../../components/app-shell";

const schedule = [
  [
    "26-JEA-0001-001-REV01",
    "26-JEA-0001",
    "Dr. Lena Reviewer",
    "2026-07-10",
    "Overdue",
    "10",
  ],
  [
    "26-JEA-0002-001-REV01",
    "26-JEA-0002",
    "Prof. Arben D.",
    "2026-07-24",
    "Due Soon",
    "4",
  ],
  [
    "26-JEA-0003-001-REV01",
    "26-JEA-0003",
    "Dr. Nora K.",
    "2026-08-04",
    "On Track",
    "15",
  ],
];

export default function ReviewSchedulePage() {
  return (
    <AppShell
      title="Review schedule"
      crumb="Editor"
      requiredPermission={[
        PERMISSIONS.reviewsViewAssigned,
        PERMISSIONS.reviewersInvite,
      ]}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <select aria-label="Status filter" className="w-48">
            <option>All statuses</option>
            <option>Overdue</option>
            <option>Due Soon</option>
            <option>Completed</option>
          </select>
          <Button variant="secondary">
            <Filter size={16} /> Apply
          </Button>
        </div>
        <Button>
          <CalendarClock size={16} /> Run reminders
        </Button>
      </div>
      <DataTable>
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs uppercase text-stone-500">
            <tr>
              <th className="px-4 py-3">Assignment</th>
              <th className="px-4 py-3">Manuscript</th>
              <th className="px-4 py-3">Reviewer</th>
              <th className="px-4 py-3">Due date</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Days</th>
            </tr>
          </thead>
          <tbody>
            {schedule.map((row) => (
              <tr key={row[0]} className="border-t border-stone-100">
                <td className="px-4 py-3 font-semibold text-moss">{row[0]}</td>
                <td className="px-4 py-3">{row[1]}</td>
                <td className="px-4 py-3">{row[2]}</td>
                <td className="px-4 py-3">{row[3]}</td>
                <td className="px-4 py-3">
                  <StatusBadge
                    tone={
                      row[4] === "Overdue"
                        ? "red"
                        : row[4] === "Due Soon"
                          ? "yellow"
                          : "green"
                    }
                  >
                    {row[4]}
                  </StatusBadge>
                </td>
                <td className="px-4 py-3">{row[5]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
    </AppShell>
  );
}
