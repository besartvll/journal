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
  const { authFetch, user } = useAuth();
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    authFetch(`/users?page=1&pageSize=50&search=${encodeURIComponent(search)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.json() as Promise<{ items: UserRow[] }>;
      })
      .then((payload) => {
        if (current) setRows(payload.items);
      })
      .catch((usersError) => {
        if (!current) return;
        setRows([]);
        setError(
          usersError instanceof Error
            ? usersError.message
            : "Unable to load users.",
        );
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [authFetch, search]);

  async function changeStatus(row: UserRow) {
    const reason = window.prompt(
      `Reason for ${row.active ? "deactivating" : "reactivating"} ${row.fullName}:`,
    );
    if (reason === null) return;
    if (reason.trim().length < 5) {
      setError("Enter a reason of at least five characters.");
      return;
    }
    if (
      !window.confirm(
        `${row.active ? "Deactivate" : "Reactivate"} ${row.email}? ${row.active ? "Existing sessions will be revoked." : "Existing roles will not be changed."}`,
      )
    )
      return;
    setPendingUserId(row.id);
    setError(null);
    setMessage(null);
    try {
      const response = await authFetch(`/users/${row.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ active: !row.active, reason: reason.trim() }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(
          Array.isArray(payload.message)
            ? payload.message.join(" ")
            : payload.message || "Unable to update account status.",
        );
      setRows((current) =>
        current.map((entry) =>
          entry.id === row.id ? { ...entry, active: payload.active } : entry,
        ),
      );
      setMessage(
        payload.changed && !payload.notificationQueued
          ? "Account status saved, but the notification could not be queued."
          : payload.changed
            ? "Account status saved and notification queued."
            : "Account status was already up to date.",
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update account status.",
      );
    } finally {
      setPendingUserId(null);
    }
  }

  async function manuallyVerifyEmail(row: UserRow) {
    if (
      !window.confirm(
        `Verify ${row.email} manually as a last resort? Continue only if resending the link did not resolve the issue and you independently confirmed that the user controls this address.`,
      )
    )
      return;
    const reason = window.prompt(
      "How did you confirm that the user controls this email address? Do not enter passwords, codes, or sensitive evidence.",
    );
    if (reason === null) return;
    if (reason.trim().length < 5 || reason.trim().length > 1000) {
      setError("Enter a reason between 5 and 1,000 characters.");
      return;
    }
    setPendingUserId(row.id);
    setError(null);
    setMessage(null);
    try {
      const response = await authFetch(`/users/${row.id}/email-verification`, {
        method: "PATCH",
        body: JSON.stringify({
          email: row.email,
          reason: reason.trim(),
          ownershipConfirmedAfterResend: true,
        }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(
          Array.isArray(payload.message)
            ? payload.message.join(" ")
            : payload.message || "Unable to verify the email address.",
        );
      setRows((current) =>
        current.map((entry) =>
          entry.id === row.id
            ? { ...entry, emailVerifiedAt: payload.emailVerifiedAt }
            : entry,
        ),
      );
      setMessage(
        payload.changed
          ? "Email verified manually. The action was recorded in the audit log."
          : "The email address was already verified.",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to verify the email address.",
      );
    } finally {
      setPendingUserId(null);
    }
  }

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
      {message ? (
        <p className="mb-4 border border-stone-200 p-4 text-sm">{message}</p>
      ) : null}
      <form
        className="mb-4 flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setMessage(null);
          setSearch(searchInput.trim());
        }}
      >
        <label className="text-sm">
          Find a user by email or name
          <input
            type="search"
            className="mt-1 block border border-stone-300 px-3 py-2"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </label>
        <button
          type="submit"
          className="border border-stone-300 px-3 py-2 text-sm"
          disabled={Boolean(pendingUserId)}
        >
          Search
        </button>
      </form>
      <DataTable>
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs uppercase text-stone-500">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Roles</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Verified</th>
              <th className="px-4 py-3">Last login</th>
              <th className="px-4 py-3">Account action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={6}>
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
                    {user?.activeRoleKey === "SYSTEM_ADMINISTRATOR" &&
                    !user.activeJournalId &&
                    row.id !== user.id &&
                    row.active &&
                    !row.emailVerifiedAt ? (
                      <button
                        type="button"
                        className="mt-2 block border border-stone-300 px-3 py-2 text-sm disabled:opacity-50"
                        disabled={Boolean(pendingUserId)}
                        onClick={() => void manuallyVerifyEmail(row)}
                      >
                        Verify email manually
                      </button>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-stone-600">
                    {row.lastLoginAt
                      ? new Date(row.lastLoginAt).toLocaleString()
                      : "Never"}
                  </td>
                  <td className="px-4 py-3">
                    {user?.activeRoleKey === "SYSTEM_ADMINISTRATOR" ? (
                      <button
                        type="button"
                        className="border border-stone-300 px-3 py-2 text-sm disabled:opacity-50"
                        disabled={Boolean(pendingUserId) || row.id === user.id}
                        onClick={() => void changeStatus(row)}
                      >
                        {pendingUserId === row.id
                          ? "Saving..."
                          : row.active
                            ? "Deactivate"
                            : "Reactivate"}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={6}>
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
