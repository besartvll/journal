"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, Palette, Save, Upload } from "lucide-react";
import { BrandingAssetPreview } from "./branding-asset-preview";
import { useAuth } from "../lib/auth";
import {
  type BrandingAssets,
  type BrandingColors,
  type PlatformBrandingAssetKind,
  uploadPlatformBrandingAsset,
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

const ASSET_FIELDS: Array<{
  key: keyof BrandingAssets;
  kind: PlatformBrandingAssetKind;
  label: string;
}> = [
  { key: "logoFileId", kind: "LOGO", label: "Primary Logo" },
  { key: "darkLogoFileId", kind: "DARK_LOGO", label: "Dark Background Logo" },
  { key: "symbolFileId", kind: "SYMBOL", label: "Institutional Symbol" },
  { key: "faviconFileId", kind: "FAVICON", label: "Favicon" },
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
  const [activeTab, setActiveTab] = useState<"colors" | "assets" | "preview">(
    "colors",
  );
  const tabId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [config, setConfig] = useState<BrandingConfig>(DEFAULT_BRANDING);
  const [savedConfig, setSavedConfig] = useState<BrandingConfig | null>(null);
  const [publishedConfig, setPublishedConfig] = useState<BrandingConfig | null>(
    null,
  );

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<
    keyof BrandingAssets | null
  >(null);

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
          setConfig(draftValue ?? publishedValue ?? DEFAULT_BRANDING);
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

  async function handleAssetUpload(
    field: keyof BrandingAssets,
    kind: PlatformBrandingAssetKind,
    file: File,
  ) {
    if (busyRef.current || loading) return;

    busyRef.current = true;
    setUploadingAsset(field);
    setError(null);
    setSuccess(null);

    try {
      const asset = await uploadPlatformBrandingAsset(authFetch, file, kind);

      editVersion.current += 1;

      setConfig((current) => ({
        ...current,
        assets: {
          ...current.assets,
          [field]: asset.id,
        },
      }));

      setSuccess(
        `${file.name} uploaded successfully. Save the draft to keep this asset.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to upload branding asset.",
      );
    } finally {
      busyRef.current = false;
      setUploadingAsset(null);
    }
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
      ...(config.assets ? { assets: { ...config.assets } } : {}),
    };

    try {
      await savePlatformDraft(authFetch, snapshot);
      setSavedConfig(snapshot);
      setSuccess("Branding draft saved successfully.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save branding draft.",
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

  const busy = loading || saving || publishing || uploadingAsset !== null;

  return (
    <section className="border border-stone-200 bg-white shadow-sm">
      <div className="flex items-start gap-3 border-b border-stone-200 px-5 py-4">
        <Palette size={21} className="mt-0.5 text-moss" />
        <div>
          <h3 className="font-semibold text-stone-950">
            Branding &amp; Appearance
          </h3>
          <p className="mt-1 text-sm text-stone-500">
            Configure the institutional visual identity of ILIRIAS Management
            System.
          </p>
        </div>
      </div>

      <div className="p-5">
        <div
          role="tablist"
          aria-label="Branding configuration"
          className="mb-6 flex flex-wrap gap-2 border-b border-stone-200 pb-3"
        >
          {(
            [
              { key: "colors", label: "Colors" },
              { key: "assets", label: "Logos & Icons" },
              { key: "preview", label: "Preview" },
            ] as const
          ).map((tab, index, tabs) => (
            <button
              key={tab.key}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              id={`${tabId}-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              aria-controls={`${tabId}-panel-${tab.key}`}
              tabIndex={activeTab === tab.key ? 0 : -1}
              className={`rounded-md px-4 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-accent)] ${activeTab === tab.key ? "bg-[var(--brand-primary)] text-white" : "text-stone-600 hover:bg-stone-100"}`}
              onClick={() => setActiveTab(tab.key)}
              onKeyDown={(event) => {
                let next = index;
                if (event.key === "ArrowRight")
                  next = (index + 1) % tabs.length;
                else if (event.key === "ArrowLeft")
                  next = (index + tabs.length - 1) % tabs.length;
                else if (event.key === "Home") next = 0;
                else if (event.key === "End") next = tabs.length - 1;
                else return;
                event.preventDefault();
                setActiveTab(tabs[next].key);
                tabRefs.current[next]?.focus();
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div
          role="tabpanel"
          id={`${tabId}-panel-colors`}
          aria-labelledby={`${tabId}-tab-colors`}
          hidden={activeTab !== "colors"}
          tabIndex={0}
        >
          <h4 className="text-sm font-semibold text-stone-900">Brand colors</h4>
          <p className="mt-1 text-sm text-stone-500">
            Choose a color or enter its hexadecimal value.
          </p>
          <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
                    onChange={(event) => updateColor(key, event.target.value)}
                    disabled={busy}
                    className="h-10 w-14 cursor-pointer rounded border border-stone-300 p-1"
                  />

                  <input
                    type="text"
                    aria-label={`${label} hex value`}
                    value={config.colors[key]}
                    onChange={(event) => updateColor(key, event.target.value)}
                    disabled={busy}
                    maxLength={7}
                    className="w-32 rounded-md border border-stone-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div
          role="tabpanel"
          id={`${tabId}-panel-assets`}
          aria-labelledby={`${tabId}-tab-assets`}
          hidden={activeTab !== "assets"}
          tabIndex={0}
        >
          <h4 className="text-sm font-semibold text-stone-900">
            Institutional assets
          </h4>
          <p className="mt-1 text-sm text-stone-500">
            Upload PNG or WebP images up to 5 MB. Save the draft after
            uploading, then publish to apply it.
          </p>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {ASSET_FIELDS.map(({ key, kind, label }) => (
              <div
                key={key}
                className="min-w-0 rounded-lg border border-stone-200 p-4"
              >
                <label
                  htmlFor={`branding-asset-${key}`}
                  className="block text-sm font-medium text-stone-800"
                >
                  {label}
                </label>

                <input
                  id={`branding-asset-${key}`}
                  type="file"
                  accept="image/png,image/webp"
                  disabled={busy}
                  className="mt-2 block w-full text-xs text-stone-600 file:mr-3 file:rounded file:border-0 file:bg-stone-100 file:px-3 file:py-2 file:text-xs file:font-medium"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";

                    if (file) {
                      void handleAssetUpload(key, kind, file);
                    }
                  }}
                />

                {uploadingAsset === key && (
                  <p
                    role="status"
                    className="mt-2 flex items-center gap-2 text-xs text-stone-600"
                  >
                    <Loader2 size={14} className="animate-spin" />
                    Uploading and verifying...
                  </p>
                )}

                {config.assets?.[key] && (
                  <>
                    <BrandingAssetPreview
                      assetId={config.assets[key]}
                      label={label}
                    />
                  </>
                )}
              </div>
            ))}
          </div>
        </div>

        <div
          role="tabpanel"
          id={`${tabId}-panel-preview`}
          aria-labelledby={`${tabId}-tab-preview`}
          hidden={activeTab !== "preview"}
          tabIndex={0}
        >
          <div className="mx-auto max-w-2xl space-y-4">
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
                {config.assets?.darkLogoFileId && (
                  <BrandingAssetPreview
                    assetId={config.assets.darkLogoFileId}
                    label="Dark Background Logo"
                  />
                )}

                <p className="mt-1 text-xs text-white/80">
                  ILIRIAS Management System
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

        <div className="mt-6 space-y-3 border-t border-stone-200 pt-4">
          {loading && (
            <p className="flex items-center gap-2 text-sm text-stone-500">
              <Loader2 size={16} className="animate-spin" />
              Loading branding settings...
            </p>
          )}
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
              disabled={
                busy || !valid || dirty || !savedConfig || !assetsSafeToPublish
              }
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
              Publishing is blocked because the draft is missing existing
              published branding assets. Preserve the asset references before
              publishing.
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
      </div>
    </section>
  );
}
