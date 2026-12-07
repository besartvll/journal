"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Button, Field } from "@jms/ui";
import { AuthPanel } from "../../components/auth-panel";
import { useAuth } from "../../lib/auth";
import { authErrorMessage } from "../../lib/api-client";

export default function WorkspacePage() {
  const router = useRouter();
  const { user, loading, setActiveWorkspace } = useAuth();

  const journals = useMemo(() => user?.journals ?? [], [user]);

  const preferredJournalId =
    user?.lastActiveJournalId &&
    journals.some((journal) => journal.id === user.lastActiveJournalId)
      ? user.lastActiveJournalId
      : user?.activeJournalId &&
          journals.some((journal) => journal.id === user.activeJournalId)
        ? user.activeJournalId
        : (journals[0]?.id ?? "");

  const [journalId, setJournalId] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [roleKey, setRoleKey] = useState("");

  const availableRoles = useMemo(() => {
    const eligible = (user?.roles ?? []).filter(
      (role) =>
        role.active &&
        (role.journalId === journalId ||
          (role.key === "REGISTERED_USER" && role.journalId === null)),
    );
    // Hide the base workspace when Author is available.
    const hasAuthor = eligible.some((role) => role.key === "AUTHOR");
    const visible = hasAuthor
      ? eligible.filter((role) => role.key !== "REGISTERED_USER")
      : eligible;

    return visible.filter(
      (role, index) =>
        visible.findIndex((entry) => entry.key === role.key) === index,
    );
  }, [user, journalId]);

  const selectedRole =
    availableRoles.find((role) => role.key === roleKey) ??
    availableRoles.find((role) => role.key === user?.activeRoleKey) ??
    availableRoles.find((role) => role.primary) ??
    availableRoles[0];
  const hasSystemAdministration = user?.roles.some(
    (role) =>
      role.key === "SYSTEM_ADMINISTRATOR" &&
      role.active &&
      role.journalId === null,
  );

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, router, user]);

  useEffect(() => {
    if (!journalId && preferredJournalId) {
      setJournalId(preferredJournalId);
    }
  }, [journalId, preferredJournalId]);

  async function continueFromJournal() {
    if (!journalId) {
      setError("Please choose a journal.");
      return;
    }

    if (!selectedRole) {
      setError("No active role is assigned for this journal.");
      return;
    }

    setError(null);
    setWorking(true);

    try {
      const nextUser = await setActiveWorkspace(journalId, selectedRole.key);

      router.replace(nextUser.redirectTo);
    } catch (workspaceError) {
      setError(authErrorMessage(workspaceError));
      setWorking(false);
    }
  }

  async function openSystemAdministration() {
    setError(null);
    setWorking(true);

    try {
      const nextUser = await setActiveWorkspace(null, "SYSTEM_ADMINISTRATOR");

      router.replace(nextUser.redirectTo);
    } catch (workspaceError) {
      setError(authErrorMessage(workspaceError));
      setWorking(false);
    }
  }

  if (loading || !user) {
    return (
      <AuthPanel title="Workspace">
        <div className="h-40 animate-pulse bg-stone-100" />
      </AuthPanel>
    );
  }

  if (journals.length === 0 && !hasSystemAdministration) {
    return (
      <AuthPanel title="Workspace">
        <div className="grid gap-4">
          <p className="text-sm text-stone-600">
            No journal workspace is assigned to this account.
          </p>
        </div>
      </AuthPanel>
    );
  }

  return (
    <AuthPanel title="Choose workspace">
      <div className="grid gap-5">
        {user.roles.some(
          (role) =>
            role.key === "SYSTEM_ADMINISTRATOR" &&
            role.active &&
            role.journalId === null,
        ) ? (
          <Button
            disabled={working}
            onClick={() => void openSystemAdministration()}
          >
            System Administration
          </Button>
        ) : null}
        <Field label="Journal">
          <select
            aria-label="Journal"
            value={journalId}
            onChange={(event) => {
              setJournalId(event.target.value);
              setRoleKey("");
              setError(null);
            }}
          >
            {journals.map((journal) => (
              <option key={journal.id} value={journal.id}>
                {journal.shortName} - {journal.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Role">
          <select
            aria-label="Role"
            value={selectedRole?.key ?? ""}
            disabled={working || availableRoles.length === 0}
            onChange={(event) => {
              setRoleKey(event.target.value);
              setError(null);
            }}
          >
            {availableRoles.length === 0 ? (
              <option value="">No assigned role</option>
            ) : (
              availableRoles.map((role) => (
                <option key={role.key} value={role.key}>
                  {role.key === "REGISTERED_USER" ? "Author" : role.name}
                </option>
              ))
            )}
          </select>
        </Field>

        {error ? (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        ) : null}

        <Button
          disabled={working || !journalId || !selectedRole}
          onClick={() => void continueFromJournal()}
        >
          <ArrowRight size={16} />
          {working ? "Opening..." : "Continue"}
        </Button>
      </div>
    </AuthPanel>
  );
}
