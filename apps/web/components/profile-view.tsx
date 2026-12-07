"use client";
import { OrcidWritePermission } from "./orcid-write-permission";

import { CheckCircle2, ExternalLink, Pencil } from "lucide-react";
import { useEffect, useState } from "react";
import { PERMISSIONS } from "@jms/shared";
import { AppShell } from "./app-shell";
import { useAuth } from "../lib/auth";

type Profile = {
  id: string;
  email: string;
  emailVerifiedAt: string | null;
  emailVerified: boolean;

  firstName: string;
  lastName: string;
  fullName: string;

  institution: string | null;
  department: string | null;
  academicTitle: string | null;
  country: string | null;
  phone: string | null;
  biography: string | null;

  orcid: string | null;
  orcidVerifiedAt: string | null;
  orcidVerified: boolean;

  scopusAuthorId: string | null;
  wosResearcherId: string | null;
  googleScholarUrl: string | null;
  researchGateUrl: string | null;
  institutionalProfileUrl: string | null;
  semanticScholarUrl: string | null;
  openAlexAuthorId: string | null;
  ssrnProfileUrl: string | null;
  repecAuthorId: string | null;
};

type ResearchPublication = {
  id: string;
  title: string;
  doi: string | null;
  journalName: string | null;
  publisher: string | null;
  publicationYear: number | null;
  publicationDate: string | null;
  volume: string | null;
  issue: string | null;
  pages: string | null;
  source: string;
  verifiedByOrcid: boolean;
  importedAt: string;
  lastSyncedAt: string | null;
};
type EditableProfile = {
  firstName: string;
  lastName: string;
  institution: string;
  department: string;
  academicTitle: string;
  country: string;
  phone: string;
  biography: string;
  orcid: string;
  scopusAuthorId: string;
  wosResearcherId: string;
  googleScholarUrl: string;
  researchGateUrl: string;
  institutionalProfileUrl: string;
  semanticScholarUrl: string;
  openAlexAuthorId: string;
  ssrnProfileUrl: string;
  repecAuthorId: string;
};

export function ProfileView() {
  const { authFetch } = useAuth();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [form, setForm] = useState<EditableProfile | null>(null);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [connectingOrcid, setConnectingOrcid] = useState(false);
  const [publications, setPublications] = useState<ResearchPublication[]>([]);
  const [publicationsLoading, setPublicationsLoading] = useState(true);
  const [syncingPublications, setSyncingPublications] = useState(false);
  const [publicationError, setPublicationError] = useState<string | null>(null);
  const [publicationSuccess, setPublicationSuccess] = useState<string | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    authFetch("/users/me/profile")
      .then(async (response) => {
        if (!response.ok) throw new Error(await responseMessage(response));
        return response.json() as Promise<Profile>;
      })
      .then((payload) => {
        if (cancelled) return;
        setProfile(payload);
        setForm(toEditable(payload));
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load profile.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authFetch]);

  useEffect(() => {
    let cancelled = false;

    authFetch("/users/me/publications")
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await responseMessage(response));
        }

        return response.json() as Promise<ResearchPublication[]>;
      })
      .then((payload) => {
        if (!cancelled) {
          setPublications(Array.isArray(payload) ? payload : []);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPublicationError(
            err instanceof Error ? err.message : "Unable to load publications.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPublicationsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authFetch]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const orcidStatus = params.get("orcid");

    if (!orcidStatus) return;

    const messages: Record<
      string,
      { type: "success" | "error"; text: string }
    > = {
      connected: {
        type: "success",
        text: "Your ORCID iD has been connected and verified successfully.",
      },
      cancelled: {
        type: "error",
        text: "ORCID connection was cancelled.",
      },
      invalid: {
        type: "error",
        text: "The ORCID authorization response was invalid.",
      },
      invalid_state: {
        type: "error",
        text: "The ORCID authorization request could not be verified. Please try again.",
      },
      exchange_failed: {
        type: "error",
        text: "We could not complete the ORCID authorization. Please try again.",
      },
      missing_id: {
        type: "error",
        text: "ORCID did not return an ORCID iD.",
      },
      invalid_id: {
        type: "error",
        text: "The ORCID iD returned by ORCID was invalid.",
      },
      already_connected: {
        type: "error",
        text: "This ORCID iD is already connected to another account.",
      },
      account_unavailable: {
        type: "error",
        text: "Your account is not available for ORCID connection.",
      },
    };

    const result = messages[orcidStatus];

    if (result?.type === "success") {
      setSuccess(result.text);
      setError(null);
    } else if (result) {
      setError(result.text);
      setSuccess(null);
    }

    window.history.replaceState({}, "", window.location.pathname);
  }, []);
  function updateField(field: keyof EditableProfile, value: string) {
    setForm((current) => (current ? { ...current, [field]: value } : current));
  }

  function cancelEdit() {
    if (profile) setForm(toEditable(profile));
    setEditing(false);
    setError(null);
    setSuccess(null);
  }

  async function connectOrcid() {
    setConnectingOrcid(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await authFetch("/auth/orcid/connect");

      if (!response.ok) {
        throw new Error(await responseMessage(response));
      }

      const payload = (await response.json()) as {
        authorizationUrl?: string;
      };

      if (!payload.authorizationUrl) {
        throw new Error("ORCID authorization URL was not returned.");
      }

      window.location.assign(payload.authorizationUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to connect to ORCID.",
      );
      setConnectingOrcid(false);
    }
  }
  async function syncPublications() {
    setSyncingPublications(true);
    setPublicationError(null);
    setPublicationSuccess(null);

    try {
      const response = await authFetch("/users/me/publications/sync", {
        method: "POST",
      });

      if (!response.ok) {
        throw new Error(await responseMessage(response));
      }

      const payload = (await response.json()) as {
        synchronized?: number;
        publications?: ResearchPublication[];
      };

      const synchronizedPublications = Array.isArray(payload.publications)
        ? payload.publications
        : [];

      setPublications(synchronizedPublications);

      const count = payload.synchronized ?? synchronizedPublications.length;

      setPublicationSuccess(
        `${count} publication${count === 1 ? "" : "s"} synchronized with Crossref.`,
      );
    } catch (err) {
      setPublicationError(
        err instanceof Error
          ? err.message
          : "Unable to synchronize publications with Crossref.",
      );
    } finally {
      setSyncingPublications(false);
    }
  }
  async function save() {
    if (!form) return;

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await authFetch("/users/me/profile", {
        method: "PATCH",
        body: JSON.stringify(form),
      });

      if (!response.ok) {
        throw new Error(await responseMessage(response));
      }

      const updated = (await response.json()) as Profile;
      setProfile(updated);
      setForm(toEditable(updated));
      setEditing(false);
      setSuccess("Profile updated successfully.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update profile.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      title="My profile"
      crumb="My workspace"
      requiredPermission={PERMISSIONS.authLogin}
    >
      {loading ? (
        <div className="h-48 animate-pulse bg-white shadow-sm" />
      ) : error && !profile ? (
        <div className="border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      ) : profile && form ? (
        <div className="mx-auto max-w-6xl space-y-6">
          <OrcidWritePermission />
          <div className="flex flex-col gap-4 border-b border-stone-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-2xl font-semibold text-stone-950">
                {profile.fullName}
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                Manage your personal, institutional and scholarly information.
              </p>
            </div>

            {!editing ? (
              <button
                type="button"
                onClick={() => {
                  setEditing(true);
                  setSuccess(null);
                  setError(null);
                }}
                className="inline-flex items-center gap-2 rounded-md bg-stone-900 px-4 py-2 text-sm font-semibold text-white"
              >
                <Pencil size={16} />
                Edit profile
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={cancelEdit}
                  disabled={saving}
                  className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving}
                  className="rounded-md bg-moss px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save changes"}
                </button>
              </div>
            )}
          </div>

          {success ? (
            <div className="border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {success}
            </div>
          ) : null}

          {error && profile ? (
            <div className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          ) : null}

          <Section
            title="Personal information"
            description="Basic information associated with your account."
          >
            <div className="grid gap-5 md:grid-cols-2">
              <Field
                label="First name"
                value={profile.firstName}
                editValue={form.firstName}
                editing={editing}
                onChange={(v) => updateField("firstName", v)}
              />
              <Field
                label="Last name"
                value={profile.lastName}
                editValue={form.lastName}
                editing={editing}
                onChange={(v) => updateField("lastName", v)}
              />

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Email
                </p>
                <div className="mt-2 flex items-center gap-2 text-sm text-stone-950">
                  {profile.email}
                  {profile.emailVerified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 size={13} />
                      Verified
                    </span>
                  ) : null}
                </div>
                {editing ? (
                  <p className="mt-1 text-xs text-stone-500">
                    Email changes require separate verification.
                  </p>
                ) : null}
              </div>

              <Field
                label="Phone"
                value={profile.phone}
                editValue={form.phone}
                editing={editing}
                onChange={(v) => updateField("phone", v)}
              />
              <Field
                label="Country"
                value={profile.country}
                editValue={form.country}
                editing={editing}
                onChange={(v) => updateField("country", v)}
              />
            </div>
          </Section>

          <Section
            title="Institutional information"
            description="Your current academic or professional affiliation."
          >
            <div className="grid gap-5 md:grid-cols-2">
              <Field
                label="Institution"
                value={profile.institution}
                editValue={form.institution}
                editing={editing}
                onChange={(v) => updateField("institution", v)}
              />
              <Field
                label="Department / Faculty"
                value={profile.department}
                editValue={form.department}
                editing={editing}
                onChange={(v) => updateField("department", v)}
              />
              <Field
                label="Academic title"
                value={profile.academicTitle}
                editValue={form.academicTitle}
                editing={editing}
                onChange={(v) => updateField("academicTitle", v)}
              />
              <Field
                label="Institutional profile"
                value={profile.institutionalProfileUrl}
                editValue={form.institutionalProfileUrl}
                editing={editing}
                type="url"
                onChange={(v) => updateField("institutionalProfileUrl", v)}
              />

              <div className="md:col-span-2">
                <Field
                  label="Biography"
                  value={profile.biography}
                  editValue={form.biography}
                  editing={editing}
                  multiline
                  onChange={(v) => updateField("biography", v)}
                />
              </div>
            </div>
          </Section>

          <Section
            title="Academic identity & profiles"
            description="Research identifiers and scholarly profile links."
          >
            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  ORCID iD
                </p>

                {editing ? (
                  <input
                    value={form.orcid}
                    onChange={(e) => updateField("orcid", e.target.value)}
                    placeholder="0000-0000-0000-0000"
                    className="mt-2 w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                  />
                ) : (
                  <div className="mt-2 space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm text-stone-950">
                      {profile.orcid ? (
                        <a
                          href={`https://orcid.org/${profile.orcid}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-moss hover:underline"
                        >
                          {profile.orcid}
                          <ExternalLink size={13} />
                        </a>
                      ) : (
                        <span>Not provided</span>
                      )}

                      {profile.orcidVerified ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 size={13} />
                          Connected & verified
                        </span>
                      ) : profile.orcid ? (
                        <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700">
                          Unverified
                        </span>
                      ) : (
                        <span className="rounded-full bg-stone-100 px-2 py-1 text-xs font-semibold text-stone-600">
                          Not connected
                        </span>
                      )}
                    </div>

                    {!profile.orcidVerified ? (
                      <div>
                        <button
                          type="button"
                          onClick={connectOrcid}
                          disabled={connectingOrcid}
                          className="inline-flex items-center justify-center rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-800 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {connectingOrcid
                            ? "Connecting to ORCID..."
                            : "Connect ORCID"}
                        </button>

                        <p className="mt-2 max-w-xl text-xs leading-5 text-stone-500">
                          Authenticate with ORCID to verify ownership of this
                          ORCID iD.
                        </p>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              <Field
                label="Scopus Author ID"
                value={profile.scopusAuthorId}
                editValue={form.scopusAuthorId}
                editing={editing}
                onChange={(v) => updateField("scopusAuthorId", v)}
              />
              <Field
                label="Web of Science ResearcherID"
                value={profile.wosResearcherId}
                editValue={form.wosResearcherId}
                editing={editing}
                onChange={(v) => updateField("wosResearcherId", v)}
              />
              <Field
                label="Google Scholar"
                value={profile.googleScholarUrl}
                editValue={form.googleScholarUrl}
                editing={editing}
                type="url"
                onChange={(v) => updateField("googleScholarUrl", v)}
              />
              <Field
                label="ResearchGate"
                value={profile.researchGateUrl}
                editValue={form.researchGateUrl}
                editing={editing}
                type="url"
                onChange={(v) => updateField("researchGateUrl", v)}
              />
              <Field
                label="Semantic Scholar"
                value={profile.semanticScholarUrl}
                editValue={form.semanticScholarUrl}
                editing={editing}
                type="url"
                onChange={(v) => updateField("semanticScholarUrl", v)}
              />
              <Field
                label="OpenAlex Author ID"
                value={profile.openAlexAuthorId}
                editValue={form.openAlexAuthorId}
                editing={editing}
                onChange={(v) => updateField("openAlexAuthorId", v)}
              />
              <Field
                label="SSRN profile"
                value={profile.ssrnProfileUrl}
                editValue={form.ssrnProfileUrl}
                editing={editing}
                type="url"
                onChange={(v) => updateField("ssrnProfileUrl", v)}
              />
              <Field
                label="RePEc Author ID"
                value={profile.repecAuthorId}
                editValue={form.repecAuthorId}
                editing={editing}
                onChange={(v) => updateField("repecAuthorId", v)}
              />
            </div>
          </Section>
          <Section
            title="Publications"
            description="Publications retrieved from Crossref using the ORCID iD associated with your scholarly profile."
          >
            <div className="space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-stone-950">
                    {publicationsLoading
                      ? "Loading publications..."
                      : `${publications.length} publication${publications.length === 1 ? "" : "s"}`}
                  </p>

                  <p className="mt-1 text-xs leading-5 text-stone-500">
                    Synchronize publication metadata associated with your ORCID
                    iD from Crossref.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={syncPublications}
                  disabled={
                    syncingPublications || publicationsLoading || !profile.orcid
                  }
                  className="inline-flex items-center justify-center rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {syncingPublications
                    ? "Syncing with Crossref..."
                    : "Sync with Crossref"}
                </button>
              </div>

              {!profile.orcid ? (
                <div className="border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  Add an ORCID iD to your profile before synchronizing
                  publications.
                </div>
              ) : null}

              {publicationSuccess ? (
                <div className="border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                  {publicationSuccess}
                </div>
              ) : null}

              {publicationError ? (
                <div className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {publicationError}
                </div>
              ) : null}

              {!publicationsLoading &&
              publications.length === 0 &&
              profile.orcid ? (
                <div className="border border-stone-200 bg-stone-50 px-4 py-5">
                  <p className="text-sm font-medium text-stone-900">
                    No publications synchronized yet.
                  </p>
                  <p className="mt-1 text-sm text-stone-500">
                    Select Sync with Crossref to retrieve publications
                    associated with your ORCID iD.
                  </p>
                </div>
              ) : null}

              {publications.length > 0 ? (
                <div className="divide-y divide-stone-200 border border-stone-200">
                  {publications.map((publication) => (
                    <article key={publication.id} className="px-5 py-4">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <h4 className="text-sm font-semibold leading-6 text-stone-950">
                            {publication.title}
                          </h4>

                          <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-sm text-stone-600">
                            {publication.journalName ? (
                              <span>{publication.journalName}</span>
                            ) : null}

                            {publication.publicationYear ? (
                              <span>· {publication.publicationYear}</span>
                            ) : null}

                            {publication.volume ? (
                              <span>· Vol. {publication.volume}</span>
                            ) : null}

                            {publication.issue ? (
                              <span>({publication.issue})</span>
                            ) : null}

                            {publication.pages ? (
                              <span>· {publication.pages}</span>
                            ) : null}
                          </div>

                          {publication.publisher ? (
                            <p className="mt-1 text-xs text-stone-500">
                              {publication.publisher}
                            </p>
                          ) : null}

                          {publication.doi ? (
                            <a
                              href={`https://doi.org/${publication.doi}`}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-moss hover:underline"
                            >
                              DOI: {publication.doi}
                              <ExternalLink size={12} />
                            </a>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 flex-wrap gap-2">
                          <span className="rounded-full bg-stone-100 px-2 py-1 text-xs font-semibold text-stone-600">
                            Crossref
                          </span>

                          {publication.verifiedByOrcid ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">
                              Verified ORCID
                            </span>
                          ) : (
                            <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700">
                              ORCID match
                            </span>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : null}
            </div>
          </Section>
        </div>
      ) : null}
    </AppShell>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border border-stone-200 bg-white shadow-sm">
      <div className="border-b border-stone-200 px-5 py-4">
        <h3 className="font-semibold text-stone-950">{title}</h3>
        <p className="mt-1 text-sm text-stone-500">{description}</p>
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Field({
  label,
  value,
  editValue,
  editing,
  onChange,
  multiline = false,
  type = "text",
}: {
  label: string;
  value: string | null;
  editValue: string;
  editing: boolean;
  onChange: (value: string) => void;
  multiline?: boolean;
  type?: "text" | "url";
}) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
        {label}
      </p>

      {editing ? (
        multiline ? (
          <textarea
            value={editValue}
            onChange={(e) => onChange(e.target.value)}
            rows={5}
            className="mt-2 w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
          />
        ) : (
          <input
            type={type}
            value={editValue}
            onChange={(e) => onChange(e.target.value)}
            className="mt-2 w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
          />
        )
      ) : type === "url" && value ? (
        <a
          href={value}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex items-center gap-1.5 break-all text-sm font-medium text-moss hover:underline"
        >
          {value}
          <ExternalLink size={14} />
        </a>
      ) : (
        <p className="mt-2 min-h-6 whitespace-pre-wrap text-sm text-stone-950">
          {value || "Not provided"}
        </p>
      )}
    </div>
  );
}

function toEditable(profile: Profile): EditableProfile {
  return {
    firstName: profile.firstName ?? "",
    lastName: profile.lastName ?? "",
    institution: profile.institution ?? "",
    department: profile.department ?? "",
    academicTitle: profile.academicTitle ?? "",
    country: profile.country ?? "",
    phone: profile.phone ?? "",
    biography: profile.biography ?? "",
    orcid: profile.orcid ?? "",
    scopusAuthorId: profile.scopusAuthorId ?? "",
    wosResearcherId: profile.wosResearcherId ?? "",
    googleScholarUrl: profile.googleScholarUrl ?? "",
    researchGateUrl: profile.researchGateUrl ?? "",
    institutionalProfileUrl: profile.institutionalProfileUrl ?? "",
    semanticScholarUrl: profile.semanticScholarUrl ?? "",
    openAlexAuthorId: profile.openAlexAuthorId ?? "",
    ssrnProfileUrl: profile.ssrnProfileUrl ?? "",
    repecAuthorId: profile.repecAuthorId ?? "",
  };
}

async function responseMessage(response: Response) {
  const payload = await response.json().catch(() => undefined);

  if (payload && typeof payload === "object" && "message" in payload) {
    const message = (payload as { message: unknown }).message;
    return Array.isArray(message) ? message.join(" ") : String(message);
  }

  return response.statusText || "Request failed.";
}
