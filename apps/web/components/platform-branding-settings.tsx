"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Palette, Save, Upload } from "lucide-react";
import { useAuth } from "../lib/auth";
import {
  type BrandingColors,
  type BrandingConfig,
  getPlatformDraft,
  getPlatformPublished,
  isValidBrandingColor,
  isValidBrandingConfig,
  publishPlatformBranding,
  savePlatformDraft,
} from "../lib/platform-branding-api";

const DEFAULT_BRANDING: BrandingConfig = {
  colors: {
    primary: "#042B4A",
    secondary: "#123E5C",
    accent: "#08748C",
    surface: "#F5F7F8",
    text: "#17212B",
  },
};

const COLOR_FIELDS: Array<{
  key: keyof BrandingColors;
  label: string;
}> = [
  { key: "primary", label: "Primary" },
  { key: "secondary", label: "Secondary" },
  { key: "accent", label: "Accent" },
  { key: "surface", label: "Surface" },
  { key: "text", label: "Text" },
];

function configSnapshot(config: BrandingConfig): string {
  return JSON.stringify(config);
}

function extractConfig(value: unknown): BrandingConfig | null {
  if (!isValidBrandingConfig(value)) return null;

  const config = value as BrandingConfig;

  return {
    colors: { ...config.colors },
    ...(config.assets ? { assets: { ...config.assets } } : {}),
  };
}

export function PlatformBrandingSettings() {
  const { authFetch } = useAuth();

  const [config, setConfig] = useState<BrandingConfig>(DEFAULT_BRANDING);
  const [savedConfig, setSavedConfig] = useState<BrandingConfig | null>(null);
  const [publishedConfig, setPublishedConfig] =
    useState<BrandingConfig | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Prevent stale asynchronous reads and concurrent edits.
  const editVersion = useRef(0);
  const busyRef = useRef(false);

  useEffect(() => {
    let active = true;
    const initialEditVersion = editVersion.current;

    async function loadBranding() {
      setLoading(true);
      setError(null);

      try {
        const [published, draft] = await Promise.all([
          getPlatformPublished(authFetch),
          getPlatformDraft(authFetch),
        ]);

        if (!active) return;

        if (published !== null && !isValidBrandingConfig(published)) {
          throw new Error("Invalid published branding configuration.");
        }

        if (draft !== null && !isValidBrandingConfig(draft)) {
          throw new Error("Invalid branding draft configuration.");
        }

        const publishedValue = extractConfig(published);
        const draftValue = extractConfig(draft);

        setPublishedConfig(publishedValue);
        setSavedConfig(draftValue);

        if (editVersion.current === initialEditVersion) {
          setConfig(
            draftValue ??
              publishedValue ??
              DEFAULT_BRANDING,
          );
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load branding settings.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadBranding();

    return () => {
      active = false;
    };
  }, [authFetch]);

  const assetFields = [
    "logoFileId",
    "darkLogoFileId",
    "symbolFileId",
    "faviconFileId",
  ] as const;

  const missingPublishedAssets = assetFields.filter(
    (field) =>
      Boolean(publishedConfig?.assets?.[field]) &&
      !savedConfig?.assets?.[field],
  );

  const assetsSafeToPublish = missingPublishedAssets.length === 0;
  const dirty =
    savedConfig === null ||
    configSnapshot(config) !== configSnapshot(savedConfig);

  const valid = COLOR_FIELDS.every(({ key }) =>
    isValidBrandingColor(config.colors[key]),
  );

  function updateColor(key: keyof BrandingColors, value: string) {
    if (busyRef.current) return;

    editVersion.current += 1;

    setConfig((current) => ({
      ...current,
      colors: {
        ...current.colors,
        [key]: value,
      },
    }));

    setSuccess(null);
  }

  async function handleSave() {
    if (busyRef.current || loading || !valid) return;

    busyRef.current = true;
    setSaving(true);
    setError(null);
    setSuccess(null);

    const snapshot = {
      ...config,
      colors: { ...config.colors },
      ...(config.assets
        ? { assets: { ...config.assets } }
        : {}),
    };

    try {
      await savePlatformDraft(authFetch, snapshot);
      setSavedConfig(snapshot);
      setSuccess("Branding draft saved successfully.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save branding draft.",
      );
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  }

  async function handlePublish() {
    if (
      busyRef.current ||
      loading ||
      !valid ||
      dirty ||
      !savedConfig ||
      !assetsSafeToPublish
    ) {
      return;
    }

    busyRef.current = true;
    setPublishing(true);
    setError(null);
    setSuccess(null);

    try {
      await publishPlatformBranding(authFetch);
      setPublishedConfig(savedConfig);
      setSuccess("Platform branding published successfully.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to publish platform branding.",
      );
    } finally {
      busyRef.current = false;
      setPublishing(false);
    }
  }

  const busy = loading || saving || publishing;

  return (
    <section className="border border-stone-200 bg-white shadow-sm">
      <div className="flex items-start gap-3 border-b border-stone-200 px-5 py-4">
        <Palette size={21} className="mt-0.5 text-moss" />
        <div>
          <h3 className="font-semibold text-stone-950">
            Branding &amp; Appearance
          </h3>
          <p className="mt-1 text-sm text-stone-500">
            Configure the institutional visual identity of ILIRIAS-MS.
          </p>
        </div>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-2">
        <div className="space-y-4">
          <h4 className="text-sm font-semibold text-stone-900">
            Brand colors
          </h4>

          {loading && (
            <p className="flex items-center gap-2 text-sm text-stone-500">
              <Loader2 size={16} className="animate-spin" />
              Loading branding settings...
            </p>
          )}

          {COLOR_FIELDS.map(({ key, label }) => (
            <div key={key}>
              <label className="block text-sm font-medium text-stone-700">
                {label}
              </label>

              <div className="mt-2 flex items-center gap-3">
                <input
                  type="color"
                  aria-label={`${label} color`}
                  value={
                    isValidBrandingColor(config.colors[key])
                      ? config.colors[key]
                      : "#000000"
                  }
                  onChange={(event) =>
                    updateColor(key, event.target.value)
                  }
                  disabled={busy}
                  className="h-10 w-14 cursor-pointer rounded border border-stone-300 p-1"
                />

                <input
                  type="text"
                  aria-label={`${label} hex value`}
                  value={config.colors[key]}
                  onChange={(event) =>
                    updateColor(key, event.target.value)
                  }
                  disabled={busy}
                  maxLength={7}
                  className="w-32 rounded-md border border-stone-300 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>
          ))}

          {!valid && (
            <p className="text-sm text-red-700">
              All colors must use the format #RRGGBB.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-3">
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={busy || !valid || !dirty}
              className="inline-flex items-center gap-2 rounded bg-moss px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Save size={16} />
              )}
              Save Draft
            </button>

            <button
              type="button"
              onClick={() => void handlePublish()}
              disabled={busy || !valid || dirty || !savedConfig || !assetsSafeToPublish}
              className="inline-flex items-center gap-2 rounded border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {publishing ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Upload size={16} />
              )}
              Publish
            </button>
          </div>

          <p className="text-xs text-stone-500">
            {dirty
              ? "You have changes that are not saved as a draft."
              : "Your current changes are saved as a draft."}
          </p>

                    {!assetsSafeToPublish && (
            <p role="alert" className="text-sm text-red-700">
              Publishing is blocked because the draft is missing
              existing published branding assets. Preserve the
              asset references before publishing.
            </p>
          )}
          {publishedConfig && (
            <p className="text-xs text-stone-500">
              A published platform branding configuration exists.
            </p>
          )}

          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}

          {success && (
            <p role="status" className="text-sm text-emerald-700">
              {success}
            </p>
          )}
        </div>

        <div className="space-y-4">
          <h4 className="text-sm font-semibold text-stone-900">
            Live preview
          </h4>

          <div
            className="overflow-hidden rounded-md border"
            style={{
              backgroundColor: config.colors.surface,
              color: config.colors.text,
            }}
          >
            <div
              className="px-5 py-4"
              style={{
                backgroundColor: config.colors.primary,
              }}
            >
              <p className="text-sm font-semibold text-white">
                ILIRIAS Research Institute
              </p>
              <p className="mt-1 text-xs text-white/80">
                Journal Management System
              </p>
            </div>

            <div className="space-y-4 p-5">
              <p className="text-sm">
                Institutional research and publishing platform.
              </p>

              <div
                className="border-l-4 p-3 text-sm"
                style={{
                  borderColor: config.colors.accent,
                  backgroundColor: "#FFFFFF",
                }}
              >
                Academic publishing workflow
              </div>

              <div
                className="rounded px-4 py-2 text-center text-sm font-medium text-white"
                style={{
                  backgroundColor: config.colors.secondary,
                }}
              >
                Preview action
              </div>
            </div>
          </div>

          <p className="text-xs text-stone-500">
            Preview only. Changes do not affect the live platform.
          </p>
        </div>
      </div>
    </section>
  );
}
