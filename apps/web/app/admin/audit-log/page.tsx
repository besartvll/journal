import { PERMISSIONS } from "@jms/shared";
import { AppShell, DataTable } from "../../../components/app-shell";

export default function AuditLogPage() {
  return (
    <AppShell
      title="Audit log"
      crumb="Administrator"
      requiredPermission={PERMISSIONS.auditRead}
    >
      <DataTable>
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs uppercase text-stone-500">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Entity</th>
            </tr>
          </thead>
          <tbody>
            {[
              [
                "2026-07-20 10:21",
                "Mira Editor",
                "reviewer.invite",
                "ReviewerAssignment",
              ],
              [
                "2026-07-20 09:48",
                "System",
                "reminder.execute",
                "ReminderExecution",
              ],
              [
                "2026-07-19 16:12",
                "Arta Krasniqi",
                "manuscript.submit",
                "Manuscript",
              ],
            ].map((row) => (
              <tr
                key={`${row[0]}-${row[2]}`}
                className="border-t border-stone-100"
              >
                <td className="px-4 py-3">{row[0]}</td>
                <td className="px-4 py-3">{row[1]}</td>
                <td className="px-4 py-3 font-mono text-xs">{row[2]}</td>
                <td className="px-4 py-3">{row[3]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
    </AppShell>
  );
}
