"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  Building2,
  Loader2,
  Plug,
  Save,
  Settings,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { PERMISSIONS } from "@jms/shared";
import { AppShell } from "./app-shell";
import { PlatformBrandingSettings } from "./platform-branding-settings";
import { NavigationLabelSettings } from "./navigation-label-settings";
import { useAuth } from "../lib/auth";

type GeneralSettings = {
  platformName: string;
  institutionName: string;
  contactEmail: string;
  timezone: string;
};

type SettingRecord = {
  key: string;
  value: unknown;
  updatedAt: string;
};

const DEFAULT_SETTINGS: GeneralSettings = {
  platformName: "ILIRIAS Management System",
  institutionName: "ILIRIAS Research Institute",
  contactEmail: "",
  timezone: "Europe/Pristina",
};

const SECTIONS = [
  {
    title: "Email & Notifications",
    icon: Bell,
    description: "Email delivery and notification configuration.",
  },
  {
    title: "Security",
    icon: ShieldCheck,
    description: "Authentication and platform security policies.",
  },
  {
    title: "Integrations",
    icon: Plug,
    description: "ORCID, Crossref, DOI and external services.",
  },
  {
    title: "Maintenance",
    icon: Wrench,
    description: "Platform status and maintenance operations.",
  },
];

async function responseError(response: Response): Promise<string> {
  const payload = await response.json().catch(() => null);

  if (payload && typeof payload === "object" && "message" in payload) {
    const message = (payload as { message: unknown }).message;
    return Array.isArray(message) ? message.join(" ") : String(message);
  }

  return `Request failed (${response.status}).`;
}

function readSettings(records: SettingRecord[]): GeneralSettings {
  const values = new Map(records.map((record) => [record.key, record.value]));

  function value(key: string, fallback: string): string {
    const stored = values.get(key);
    return typeof stored === "string" ? stored : fallback;
  }

  return {
    platformName: value("general.platformName", DEFAULT_SETTINGS.platformName),
    institutionName: value(
      "general.institutionName",
      DEFAULT_SETTINGS.institutionName,
    ),
    contactEmail: value("general.contactEmail", DEFAULT_SETTINGS.contactEmail),
    timezone: value("general.timezone", DEFAULT_SETTINGS.timezone),
  };
}

export function SystemSettingsView() {
  const { authFetch } = useAuth();

  const [settings, setSettings] = useState<GeneralSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadSettings() {
      try {
        const response = await authFetch("/settings/system");

        if (!response.ok) {
          throw new Error(await responseError(response));
        }

        const records = (await response.json()) as SettingRecord[];

        if (!Array.isArray(records)) {
          throw new Error("Unexpected settings response.");
        }

        if (active) {
          setSettings(readSettings(records));
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Unable to load settings.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadSettings();

    return () => {
      active = false;
    };
  }, [authFetch]);

  function update(field: keyof GeneralSettings, value: string) {
    setSettings((current) => ({ ...current, [field]: value }));
    setSuccess(null);
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loading) return;

    setError(null);
    setSuccess(null);

    const payload = {
      platformName: settings.platformName.trim(),
      institutionName: settings.institutionName.trim(),
      contactEmail: settings.contactEmail.trim(),
      timezone: settings.timezone.trim(),
    };

    setSaving(true);

    try {
      const response = await authFetch("/settings/system/general", {
        method: "PUT",
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(await responseError(response));
      }

      const records = (await response.json()) as SettingRecord[];

      if (!Array.isArray(records)) {
        throw new Error("Unexpected save response.");
      }

      setSettings(readSettings(records));
      window.dispatchEvent(new Event("platform-identity-updated"));
      setSuccess("General settings saved successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save settings.");
    } finally {
      setSaving(false);
    }
  }

  const fields: Array<{
    key: keyof GeneralSettings;
    label: string;
    description: string;
    type: string;
  }> = [
    {
      key: "platformName",
      label: "Platform name",
      description: "Name displayed for the journal management platform.",
      type: "text",
    },
    {
      key: "institutionName",
      label: "Institution name",
      description: "Institution responsible for the platform.",
      type: "text",
    },
    {
      key: "contactEmail",
      label: "Contact email",
      description: "Public institutional contact address.",
      type: "email",
    },
    {
      key: "timezone",
      label: "Timezone",
      description: "IANA timezone, for example Europe/Pristina.",
      type: "text",
    },
  ];

  return (
    <AppShell
      title="System Settings"
      crumb="Administrator"
      requiredPermission={PERMISSIONS.settingsManage}
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="border-b border-stone-200 pb-5">
          <div className="flex items-center gap-3">
            <Settings size={24} className="text-moss" />
            <h2 className="text-2xl font-semibold text-stone-950">
              System Settings
            </h2>
          </div>
          <p className="mt-2 text-sm text-stone-600">
            Manage platform-wide configuration for ILIRIAS Management System.
          </p>
        </div>

        <section className="border border-stone-200 bg-white shadow-sm">
          <div className="flex items-start gap-3 border-b border-stone-200 px-5 py-4">
            <Building2 size={21} className="mt-0.5 text-moss" />
            <div>
              <h3 className="font-semibold text-stone-950">General</h3>
              <p className="mt-1 text-sm text-stone-500">
                Core institutional and platform information.
              </p>
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-5 p-5">
            {loading ? (
              <div className="flex items-center gap-2 text-sm text-stone-600">
                <Loader2 size={17} className="animate-spin" />
                Loading system settings...
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {fields.map((field) => (
                  <div key={field.key}>
                    <label
                      htmlFor={field.key}
                      className="block text-sm font-medium text-stone-800"
                    >
                      {field.label}
                    </label>
                    <input
                      id={field.key}
                      type={field.type}
                      required
                      value={settings[field.key]}
                      onChange={(event) =>
                        update(field.key, event.target.value)
                      }
                      className="mt-2 w-full rounded-md border border-stone-300 px-3 py-2 text-sm focus:border-moss focus:outline-none"
                    />
                    <p className="mt-1.5 text-xs text-stone-500">
                      {field.description}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {error ? (
              <div
                role="alert"
                className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {error}
              </div>
            ) : null}

            {success ? (
              <div
                role="status"
                className="border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
              >
                {success}
              </div>
            ) : null}

            <div className="flex justify-end border-t border-stone-200 pt-5">
              <button
                type="submit"
                disabled={loading || saving || Boolean(error && loading)}
                className="inline-flex items-center gap-2 rounded-md bg-moss px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Save size={16} />
                )}
                {saving ? "Saving..." : "Save changes"}
              </button>
            </div>
          </form>
        </section>

        <NavigationLabelSettings />

        <section className="rounded border border-[#DCE3E8] bg-white p-5">
          <h3 className="font-semibold text-[#042B4A]">
            Email & Notifications
          </h3>
          <p className="mt-2 text-sm text-[#5D6974]">
            Inspect existing communication definitions and delivery history.
          </p>
          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            <a
              href="/admin/settings/email/templates"
              className="font-medium text-[#08748C] hover:underline"
            >
              Email Templates
            </a>
            <a
              href="/admin/settings/email"
              className="text-[#08748C] hover:underline"
            >
              Email Delivery Monitor
            </a>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
            Additional configuration
          </h3>

          <div className="grid gap-3 md:grid-cols-2">
            {SECTIONS.map(({ title, description, icon: Icon }) => (
              <div
                key={title}
                className="flex items-start gap-3 border border-stone-200 bg-white p-4"
              >
                <Icon size={20} className="mt-0.5 text-stone-500" />
                <div>
                  <p className="font-medium text-stone-900">
                    {title === "Integrations" ? (
                      <a
                        href="/admin/settings/integrations"
                        className="text-[var(--brand-accent)] hover:underline"
                      >
                        {title} {"->"}
                      </a>
                    ) : title === "Email & Notifications" ? (
                      <a
                        href="/admin/settings/email"
                        className="text-[#08748C] hover:underline"
                      >
                        {title} {"->"}
                      </a>
                    ) : (
                      <a
                        href={
                          title === "Security"
                            ? "/admin/settings/security"
                            : "/admin/settings/maintenance"
                        }
                        className="text-moss hover:underline"
                      >
                        {title} {"->"}
                      </a>
                    )}
                  </p>
                  <p className="mt-1 text-xs text-stone-500">{description}</p>
                  <p className="mt-2 text-xs text-stone-400">
                    {title === "Integrations"
                      ? "Manage ORCID, Crossref and publication synchronization"
                      : title === "Email & Notifications"
                        ? "Open delivery monitor"
                        : "Open administrative controls"}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <PlatformBrandingSettings />
      </div>
    </AppShell>
  );
}
