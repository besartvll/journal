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

export type AuthFetch = (
  path: string,
  init?: RequestInit,
) => Promise<Response>;

export async function brandingResponseError(
  response: Response,
): Promise<string> {
  const payload = await response.json().catch(() => null);

  if (
    payload &&
    typeof payload === "object" &&
    "message" in payload
  ) {
    const message = (payload as { message: unknown }).message;
    return Array.isArray(message)
      ? message.join(" ")
      : String(message);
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

export async function getPlatformDraft(
  authFetch: AuthFetch,
): Promise<unknown> {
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

export function isValidBrandingConfig(
  value: unknown,
): value is BrandingConfig {
  if (!value || typeof value !== "object") return false;

  const candidate = value as Record<string, unknown>;
  const colors = candidate.colors;

  if (!colors || typeof colors !== "object") return false;

  const colorValues = colors as Record<string, unknown>;

  const validColors = (
    ["primary", "secondary", "accent", "surface", "text"]
      .every(
        (key) =>
          typeof colorValues[key] === "string" &&
          isValidBrandingColor(colorValues[key]),
      )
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
