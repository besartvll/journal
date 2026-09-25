"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Plus, RefreshCw, X } from "lucide-react";
import { Field, StatusBadge } from "@jms/ui";
import { PERMISSIONS } from "@jms/shared";
import { AppShell, DataTable } from "../../../components/app-shell";
import { useAuth } from "../../../lib/auth";

type JournalRow = {
  id: string;
  name: string;
  shortName: string;
  doiCode: string | null;
  issn: string | null;
  eIssn: string | null;
  publisher: string | null;
  website: string | null;
  contactEmail: string;
  editorialOfficeAddress: string | null;
  defaultLanguage: string;
  supportedLanguages: string[];
  reviewModel: string;
  timeZone: string;
  active: boolean;
  _count?: {
    manuscripts: number;
    volumes: number;
  };
};

type JournalForm = {
  name: string;
  shortName: string;
  doiCode: string;
  issn: string;
  eIssn: string;
  publisher: string;
  website: string;
  contactEmail: string;
  editorialOfficeAddress: string;
  defaultLanguage: string;
  supportedLanguages: string;
  reviewModel: string;
  timeZone: string;
};

const EMPTY_FORM: JournalForm = {
  name: "",
  shortName: "",
  doiCode: "",
  issn: "",
  eIssn: "",
  publisher: "Ilirias Research Institute",
  website: "",
  contactEmail: "",
  editorialOfficeAddress: "",
  defaultLanguage: "en",
  supportedLanguages: "en",
  reviewModel: "DOUBLE_BLIND",
  timeZone: "Europe/Budapest",
};

export default function JournalsAdminPage() {
  const { authFetch, hasPermission } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const isEditorialRoute = pathname.startsWith("/editor/");
  const journalBasePath = isEditorialRoute
    ? "/editor/journals"
    : "/admin/journals";

  const [rows, setRows] = useState<JournalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<JournalRow | null>(null);
  const [form, setForm] = useState<JournalForm>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const canCreate = hasPermission(PERMISSIONS.journalsCreate);
  const canUpdate = hasPermission(PERMISSIONS.journalsUpdate);
  const canManageJournal =
    canUpdate || hasPermission(PERMISSIONS.journalsManage);
  const canActivate = hasPermission(PERMISSIONS.journalsActivate);
  const canDeactivate = hasPermission(PERMISSIONS.journalsDeactivate);

  const loadJournals = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await authFetch("/journals/admin");

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const payload = (await response.json()) as JournalRow[];
      setRows(payload);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load journals.",
      );
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    void loadJournals();
  }, [loadJournals]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setError(null);
    setSuccess(null);
    setFormOpen(true);
  }

  function openEdit(journal: JournalRow) {
    setEditing(journal);
    setForm({
      name: journal.name,
      shortName: journal.shortName,
      doiCode: journal.doiCode ?? "",
      issn: journal.issn ?? "",
      eIssn: journal.eIssn ?? "",
      publisher: journal.publisher ?? "",
      website: journal.website ?? "",
      contactEmail: journal.contactEmail,
      editorialOfficeAddress: journal.editorialOfficeAddress ?? "",
      defaultLanguage: journal.defaultLanguage,
      supportedLanguages: journal.supportedLanguages.join(", "),
      reviewModel: journal.reviewModel,
      timeZone: journal.timeZone,
    });
    setError(null);
    setSuccess(null);
    setFormOpen(true);
  }

  function closeForm() {
    if (working) return;
    setFormOpen(false);
    setEditing(null);
    setForm(EMPTY_FORM);
  }

  function updateField(field: keyof JournalForm, value: string) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function saveJournal() {
    if (editing ? !canUpdate : !canCreate) return;

    setWorking(true);
    setError(null);
    setSuccess(null);

    try {
      const payload = {
        name: form.name.trim(),
        shortName: form.shortName.trim(),
        ...(form.doiCode.trim()
          ? { doiCode: form.doiCode.trim().toLowerCase() }
          : {}),
        ...(form.issn.trim() ? { issn: form.issn.trim() } : {}),
        ...(form.eIssn.trim() ? { eIssn: form.eIssn.trim() } : {}),
        ...(form.publisher.trim()
          ? { publisher: form.publisher.trim() }
          : {}),
        ...(form.website.trim() ? { website: form.website.trim() } : {}),
        contactEmail: form.contactEmail.trim(),
        ...(form.editorialOfficeAddress.trim()
          ? { editorialOfficeAddress: form.editorialOfficeAddress.trim() }
          : {}),
        defaultLanguage: form.defaultLanguage.trim(),
        supportedLanguages: form.supportedLanguages
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
        reviewModel: form.reviewModel,
        timeZone: form.timeZone.trim(),
      };

      const response = await authFetch(
        editing ? `/journals/admin/${editing.id}` : "/journals/admin",
        {
          method: editing ? "PUT" : "POST",
          body: JSON.stringify(payload),
        },
      );

      if (!response.ok) {
        throw new Error(await response.text());
      }

      setSuccess(
        editing
          ? "Journal information updated successfully."
          : "Journal created as inactive. Assign journal staff before activation.",
      );

      setFormOpen(false);
      setEditing(null);
      setForm(EMPTY_FORM);

      await loadJournals();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save journal.",
      );
    } finally {
      setWorking(false);
    }
  }

  async function changeStatus(journal: JournalRow) {
    if (journal.active ? !canDeactivate : !canActivate) return;

    const action = journal.active ? "deactivate" : "activate";

    const confirmed = window.confirm(
      journal.active
        ? `Deactivate ${journal.name}?`
        : `Activate ${journal.name}?`,
    );

    if (!confirmed) return;

    setWorking(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await authFetch(
        `/journals/admin/${journal.id}/${action}`,
        {
          method: "PATCH",
        },
      );

      if (!response.ok) {
        throw new Error(await response.text());
      }

      setSuccess(
        journal.active
          ? "Journal deactivated successfully."
          : "Journal activated successfully.",
      );

      await loadJournals();
    } catch (statusError) {
      setError(
        statusError instanceof Error
          ? statusError.message
          : "Unable to change journal status.",
      );
    } finally {
      setWorking(false);
    }
  }

  return (
    <AppShell
      title="Journals"
      crumb={isEditorialRoute ? "Editorial" : "Administration"}
      requiredPermission={[
        PERMISSIONS.journalsUpdate,
        PERMISSIONS.journalsManage,
      ]}
    >
      <div className="mb-5 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-stone-950">
            Journal administration
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-stone-600">
            Create and maintain journals operated by Ilirias Research Institute.
            New journals remain inactive until their configuration and staff
            assignments are complete.
          </p>
        </div>

        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            disabled={loading || working}
            onClick={() => void loadJournals()}
            className="inline-flex items-center gap-2 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw size={16} />
            Refresh
          </button>

          {canCreate ? (
            <button
              type="button"
              disabled={working}
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-md bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus size={16} />
              Create journal
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <section className="mb-4 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </section>
      ) : null}

      {success ? (
        <section className="mb-4 border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          {success}
        </section>
      ) : null}

      <DataTable>
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs uppercase text-stone-500">
            <tr>
              <th className="px-4 py-3">Journal</th>
              <th className="px-4 py-3">DOI code</th>
              <th className="px-4 py-3">ISSN</th>
              <th className="px-4 py-3">Content</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={6}>
                  Loading journals...
                </td>
              </tr>
            ) : rows.length ? (
              rows.map((journal) => (
                <tr
                  key={journal.id}
                  className="border-t border-stone-100 align-top"
                >
                  <td className="px-4 py-4">
                    <p className="font-semibold text-stone-950">
                      {journal.name}
                    </p>
                    <p className="mt-1 text-xs text-stone-500">
                      {journal.shortName}
                      {journal.publisher ? ` · ${journal.publisher}` : ""}
                    </p>
                  </td>

                  <td className="px-4 py-4 font-mono text-xs text-stone-700">
                    {journal.doiCode ?? "Not assigned"}
                  </td>

                  <td className="px-4 py-4 text-stone-700">
                    {journal.issn ?? journal.eIssn ?? "Not assigned"}
                  </td>

                  <td className="px-4 py-4 text-stone-700">
                    <p>
                      {journal._count?.manuscripts ?? 0} manuscript
                      {(journal._count?.manuscripts ?? 0) === 1 ? "" : "s"}
                    </p>
                    <p className="mt-1 text-xs text-stone-500">
                      {journal._count?.volumes ?? 0} volume
                      {(journal._count?.volumes ?? 0) === 1 ? "" : "s"}
                    </p>
                  </td>

                  <td className="px-4 py-4">
                    <StatusBadge tone={journal.active ? "green" : "neutral"}>
                      {journal.active ? "Active" : "Inactive"}
                    </StatusBadge>
                  </td>

                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-2">
                      {canManageJournal ? (
                        <>
                          <button
                            type="button"
                            disabled={working}
                            onClick={() => {
                              router.push(`${journalBasePath}/${journal.id}`);
                            }}
                            className="rounded-md bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                          >
                            Manage
                          </button>

                          {canUpdate ? (
                            <button
                            type="button"
                            disabled={working}
                            onClick={() => openEdit(journal)}
                            className="rounded-md border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                          >
                            Edit
                          </button>
                          ) : null}
                        </>
                      ) : null}

                      {journal.active && canDeactivate ? (
                        <button
                          type="button"
                          disabled={working}
                          onClick={() => void changeStatus(journal)}
                          className="rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          Deactivate
                        </button>
                      ) : null}

                      {!journal.active && canActivate ? (
                        <button
                          type="button"
                          disabled={working}
                          onClick={() => void changeStatus(journal)}
                          className="rounded-md border border-green-200 px-3 py-1.5 text-xs font-medium text-green-700 hover:bg-green-50 disabled:opacity-50"
                        >
                          Activate
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="px-4 py-6 text-stone-600" colSpan={6}>
                  No journals found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </DataTable>

      {formOpen ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-stone-950/30">
          <section className="h-full w-full max-w-2xl overflow-y-auto bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-start justify-between border-b border-stone-200 bg-white px-6 py-5">
              <div>
                <h2 className="text-lg font-semibold text-stone-950">
                  {editing ? "Edit journal" : "Create journal"}
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  {editing
                    ? "Update the journal institutional and publishing identity."
                    : "The journal will be created as inactive."}
                </p>
              </div>

              <button
                type="button"
                disabled={working}
                onClick={closeForm}
                className="rounded-md p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50"
                aria-label="Close journal form"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid gap-5 p-6 md:grid-cols-2">
              <div className="md:col-span-2">
                <Field label="Journal name">
                  <input
                    value={form.name}
                    disabled={working}
                    onChange={(event) =>
                      updateField("name", event.target.value)
                    }
                  />
                </Field>
              </div>

              <Field label="Acronym">
                <input
                  value={form.shortName}
                  disabled={working}
                  onChange={(event) =>
                    updateField("shortName", event.target.value)
                  }
                />
              </Field>

              <Field label="DOI code">
                <input
                  value={form.doiCode}
                  disabled={working}
                  placeholder="e.g. jea"
                  onChange={(event) =>
                    updateField("doiCode", event.target.value)
                  }
                />
              </Field>

              <Field label="ISSN">
                <input
                  value={form.issn}
                  disabled={working}
                  placeholder="0000-0000"
                  onChange={(event) =>
                    updateField("issn", event.target.value)
                  }
                />
              </Field>

              <Field label="eISSN">
                <input
                  value={form.eIssn}
                  disabled={working}
                  placeholder="0000-0000"
                  onChange={(event) =>
                    updateField("eIssn", event.target.value)
                  }
                />
              </Field>

              <div className="md:col-span-2">
                <Field label="Publisher">
                  <input
                    value={form.publisher}
                    disabled={working}
                    onChange={(event) =>
                      updateField("publisher", event.target.value)
                    }
                  />
                </Field>
              </div>

              <div className="md:col-span-2">
                <Field label="Website">
                  <input
                    value={form.website}
                    disabled={working}
                    placeholder="https://..."
                    onChange={(event) =>
                      updateField("website", event.target.value)
                    }
                  />
                </Field>
              </div>

              <div className="md:col-span-2">
                <Field label="Contact email">
                  <input
                    type="email"
                    value={form.contactEmail}
                    disabled={working}
                    onChange={(event) =>
                      updateField("contactEmail", event.target.value)
                    }
                  />
                </Field>
              </div>

              <div className="md:col-span-2">
                <Field label="Editorial office address">
                  <input
                    value={form.editorialOfficeAddress}
                    disabled={working}
                    onChange={(event) =>
                      updateField(
                        "editorialOfficeAddress",
                        event.target.value,
                      )
                    }
                  />
                </Field>
              </div>

              <Field label="Default language">
                <input
                  value={form.defaultLanguage}
                  disabled={working}
                  onChange={(event) =>
                    updateField("defaultLanguage", event.target.value)
                  }
                />
              </Field>

              <Field label="Supported languages">
                <input
                  value={form.supportedLanguages}
                  disabled={working}
                  placeholder="en, sq"
                  onChange={(event) =>
                    updateField("supportedLanguages", event.target.value)
                  }
                />
              </Field>

              <Field label="Review model">
                <select
                  value={form.reviewModel}
                  disabled={working}
                  onChange={(event) =>
                    updateField("reviewModel", event.target.value)
                  }
                >
                  <option value="DOUBLE_BLIND">Double blind</option>
                  <option value="SINGLE_BLIND">Single blind</option>
                  <option value="OPEN_REVIEW">Open review</option>
                </select>
              </Field>

              <Field label="Time zone">
                <input
                  value={form.timeZone}
                  disabled={working}
                  onChange={(event) =>
                    updateField("timeZone", event.target.value)
                  }
                />
              </Field>
            </div>

            <div className="sticky bottom-0 flex justify-end gap-3 border-t border-stone-200 bg-white px-6 py-4">
              <button
                type="button"
                disabled={working}
                onClick={closeForm}
                className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={
                  working ||
                  !form.name.trim() ||
                  !form.shortName.trim() ||
                  !form.contactEmail.trim()
                }
                onClick={() => void saveJournal()}
                className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {working
                  ? "Saving..."
                  : editing
                    ? "Save changes"
                    : "Create journal"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}