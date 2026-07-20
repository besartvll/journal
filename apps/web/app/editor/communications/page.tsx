import { MailPlus } from "lucide-react";
import { Button, StatusBadge } from "@jms/ui";
import { PERMISSIONS } from "@jms/shared";
import { AppShell, DataTable } from "../../../components/app-shell";

export default function CommunicationsPage() {
  return (
    <AppShell
      title="Communication log"
      crumb="Editor"
      requiredPermission={PERMISSIONS.communicationsView}
    >
      <div className="mb-4 flex justify-end">
        <Button>
          <MailPlus size={16} /> Log external email
        </Button>
      </div>
      <DataTable>
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs uppercase text-stone-500">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Recipient</th>
              <th className="px-4 py-3">Subject</th>
              <th className="px-4 py-3">Delivery</th>
            </tr>
          </thead>
          <tbody>
            {[
              [
                "2026-07-01",
                "Submission Acknowledgement",
                "author@example.org",
                "Submission Acknowledgement - 26-JEA-0001",
                "Sent",
              ],
              [
                "2026-07-02",
                "Reviewer Invitation",
                "reviewer@example.org",
                "Reviewer Invitation - 26-JEA-0001",
                "Sent",
              ],
              [
                "2026-07-17",
                "Reviewer Reminder",
                "reviewer@example.org",
                "Reviewer Reminder - 26-JEA-0001",
                "Queued",
              ],
            ].map((row) => (
              <tr
                key={`${row[0]}-${row[1]}`}
                className="border-t border-stone-100"
              >
                <td className="px-4 py-3">{row[0]}</td>
                <td className="px-4 py-3">{row[1]}</td>
                <td className="px-4 py-3">{row[2]}</td>
                <td className="px-4 py-3">{row[3]}</td>
                <td className="px-4 py-3">
                  <StatusBadge tone={row[4] === "Sent" ? "green" : "blue"}>
                    {row[4]}
                  </StatusBadge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
    </AppShell>
  );
}
