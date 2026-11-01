export type BrandingColors = {
  primary: string;
  secondary: string;
  accent: string;
  surface: string;
  text: string;
};

export type BrandingAssets = {
  logoFileId?: string;
  darkLogoFileId?: string;
  symbolFileId?: string;
  faviconFileId?: string;
};

export type BrandingConfig = {
  colors: BrandingColors;
  assets?: BrandingAssets;
};

export type AuthFetch = (path: string, init?: RequestInit) => Promise<Response>;

export async function brandingResponseError(
  response: Response,
): Promise<string> {
  const payload = await response.json().catch(() => null);

  if (payload && typeof payload === "object" && "message" in payload) {
    const message = (payload as { message: unknown }).message;
    return Array.isArray(message) ? message.join(" ") : String(message);
  }

  return `Branding request failed (${response.status}).`;
}

export async function getPlatformPublished(
  authFetch: AuthFetch,
): Promise<unknown> {
  const response = await authFetch("/branding/platform");

  if (!response.ok) {
    throw new Error(await brandingResponseError(response));
  }

  const body = await response.text();

  if (!body.trim()) {
    return null;
  }

  return JSON.parse(body) as unknown;
}

export async function getPlatformDraft(authFetch: AuthFetch): Promise<unknown> {
  const response = await authFetch("/branding/platform/draft");

  if (!response.ok) {
    throw new Error(await brandingResponseError(response));
  }

  const body = await response.text();

  if (!body.trim()) {
    return null;
  }

  return JSON.parse(body) as unknown;
}

export async function savePlatformDraft(
  authFetch: AuthFetch,
  config: BrandingConfig,
): Promise<void> {
  const response = await authFetch("/branding/platform/draft", {
    method: "PUT",
    body: JSON.stringify(config),
  });

  if (!response.ok) {
    throw new Error(await brandingResponseError(response));
  }
}

export async function publishPlatformBranding(
  authFetch: AuthFetch,
): Promise<void> {
  const response = await authFetch("/branding/platform/publish", {
    method: "POST",
  });

  if (!response.ok) {
    throw new Error(await brandingResponseError(response));
  }
}

export function isValidBrandingColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

export function isValidBrandingConfig(value: unknown): value is BrandingConfig {
  if (!value || typeof value !== "object") return false;

  const candidate = value as Record<string, unknown>;
  const colors = candidate.colors;

  if (!colors || typeof colors !== "object") return false;

  const colorValues = colors as Record<string, unknown>;

  const validColors = [
    "primary",
    "secondary",
    "accent",
    "surface",
    "text",
  ].every(
    (key) =>
      typeof colorValues[key] === "string" &&
      isValidBrandingColor(colorValues[key]),
  );

  if (!validColors) return false;

  if (candidate.assets === undefined) return true;

  if (
    !candidate.assets ||
    typeof candidate.assets !== "object" ||
    Array.isArray(candidate.assets)
  ) {
    return false;
  }

  const assets = candidate.assets as Record<string, unknown>;
  const assetFields = [
    "logoFileId",
    "darkLogoFileId",
    "symbolFileId",
    "faviconFileId",
  ];

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  return Object.entries(assets).every(
    ([key, assetId]) =>
      assetFields.includes(key) &&
      typeof assetId === "string" &&
      uuidPattern.test(assetId),
  );
}

export type PlatformBrandingAssetKind =
  "LOGO" | "DARK_LOGO" | "SYMBOL" | "FAVICON";

export type PlatformBrandingUploadResult = {
  id: string;
  kind: PlatformBrandingAssetKind;
  mimeType: string;
  sizeBytes: number;
  processingStatus: "READY";
};

const MAX_BRANDING_UPLOAD_BYTES = 5 * 1024 * 1024;

export async function uploadPlatformBrandingAsset(
  authFetch: AuthFetch,
  file: File,
  kind: PlatformBrandingAssetKind,
): Promise<PlatformBrandingUploadResult> {
  if (!["image/png", "image/webp"].includes(file.type)) {
    throw new Error("Only PNG and WebP images are supported.");
  }

  if (file.size === 0 || file.size > MAX_BRANDING_UPLOAD_BYTES) {
    throw new Error("Image must be between 1 byte and 5 MB.");
  }

  const buffer = await file.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  const checksum = Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  const initiateResponse = await authFetch(
    "/branding/assets/platform/initiate-upload",
    {
      method: "POST",
      body: JSON.stringify({
        filename: file.name,
        kind,
        mimeType: file.type,
        sizeBytes: file.size,
        checksum,
      }),
    },
  );

  if (!initiateResponse.ok) {
    throw new Error(await brandingResponseError(initiateResponse));
  }

  const initiation = (await initiateResponse.json()) as {
    asset: { id: string };
    uploadUrl: string;
    headers: Record<string, string>;
  };

  if (!initiation.asset?.id || !initiation.uploadUrl || !initiation.headers) {
    throw new Error("Invalid upload initiation response.");
  }

  // Upload directly to the signed MinIO URL without the auth token.
  const uploadResponse = await fetch(initiation.uploadUrl, {
    method: "PUT",
    headers: initiation.headers,
    body: buffer,
  });

  if (!uploadResponse.ok) {
    throw new Error(`Image upload failed (${uploadResponse.status}).`);
  }

  const finalizeResponse = await authFetch(
    `/branding/assets/platform/${encodeURIComponent(initiation.asset.id)}/finalize-upload`,
    {
      method: "POST",
      body: JSON.stringify({ checksum }),
    },
  );

  if (!finalizeResponse.ok) {
    throw new Error(await brandingResponseError(finalizeResponse));
  }

  const result =
    (await finalizeResponse.json()) as PlatformBrandingUploadResult;

  if (
    result.id !== initiation.asset.id ||
    result.kind !== kind ||
    result.processingStatus !== "READY"
  ) {
    throw new Error("Invalid branding asset finalization response.");
  }

  return result;
}
