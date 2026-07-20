"use client";

import { useEffect, useState } from "react";
import { StatusBadge } from "@jms/ui";
import { PERMISSIONS } from "@jms/shared";
import { AppShell, DataTable } from "../../../components/app-shell";
import { useAuth } from "../../../lib/auth";

type RoleRow = {
  id: string;
  name: string;
  description: string | null;
  systemRole: boolean;
  userCount: number;
  permissions: string[];
};

export default function RolesAdminPage() {
  const { authFetch } = useAuth();
  const [rows, setRows] = useState<RoleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authFetch("/roles?page=1&pageSize=50")
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.json() as Promise<{ items: RoleRow[] }>;
      })
      .then((payload) => setRows(payload.items))
      .catch((rolesError) =>
        setError(
          rolesError instanceof Error
            ? rolesError.message
            : "Unable to load roles.",
        ),
      )
      .finally(() => setLoading(false));
  }, [authFetch]);

  return (
    <AppShell
      title="Roles and permissions"
      crumb="Administrator"
      requiredPermission={PERMISSIONS.rolesView}
    >
      {error ? (
        <section className="mb-4 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </section>
      ) : null}
      <DataTable>
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs uppercase text-stone-500">
            <tr>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Users</th>
              <th className="px-4 py-3">Permissions</th>
              <th className="px-4 py-3">Protection</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={4}>
                  Loading roles...
                </td>
              </tr>
            ) : rows.length ? (
              rows.map((row) => (
                <tr key={row.id} className="border-t border-stone-100">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-stone-950">{row.name}</p>
                    <p className="text-xs text-stone-500">
                      {row.description ?? "Default journal role"}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-stone-700">{row.userCount}</td>
                  <td className="px-4 py-3 text-stone-700">
                    {row.permissions.slice(0, 6).join(", ")}
                    {row.permissions.length > 6 ? "..." : ""}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={row.systemRole ? "blue" : "neutral"}>
                      {row.systemRole ? "System role" : "Custom"}
                    </StatusBadge>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={4}>
                  No roles found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </DataTable>
    </AppShell>
  );
}
