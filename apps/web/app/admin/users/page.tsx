"use client";

import { useEffect, useState } from "react";
import { StatusBadge } from "@jms/ui";
import { PERMISSIONS } from "@jms/shared";
import { AppShell, DataTable } from "../../../components/app-shell";
import { useAuth } from "../../../lib/auth";

type UserRow = {
  id: string;
  email: string;
  fullName: string;
  active: boolean;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  roles: Array<{ role: { name: string } }>;
};

export default function UsersAdminPage() {
  const { authFetch } = useAuth();
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authFetch("/users?page=1&pageSize=50")
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.json() as Promise<{ items: UserRow[] }>;
      })
      .then((payload) => setRows(payload.items))
      .catch((usersError) =>
        setError(
          usersError instanceof Error
            ? usersError.message
            : "Unable to load users.",
        ),
      )
      .finally(() => setLoading(false));
  }, [authFetch]);

  return (
    <AppShell
      title="Users"
      crumb="Administrator"
      requiredPermission={PERMISSIONS.usersView}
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
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Roles</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Verified</th>
              <th className="px-4 py-3">Last login</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={5}>
                  Loading users...
                </td>
              </tr>
            ) : rows.length ? (
              rows.map((row) => (
                <tr key={row.id} className="border-t border-stone-100">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-stone-950">
                      {row.fullName}
                    </p>
                    <p className="text-xs text-stone-500">{row.email}</p>
                  </td>
                  <td className="px-4 py-3 text-stone-700">
                    {row.roles.map((entry) => entry.role.name).join(", ")}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={row.active ? "green" : "red"}>
                      {row.active ? "Active" : "Deactivated"}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      tone={row.emailVerifiedAt ? "green" : "yellow"}
                    >
                      {row.emailVerifiedAt ? "Verified" : "Pending"}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-stone-600">
                    {row.lastLoginAt
                      ? new Date(row.lastLoginAt).toLocaleString()
                      : "Never"}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={5}>
                  No users found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </DataTable>
    </AppShell>
  );
}
