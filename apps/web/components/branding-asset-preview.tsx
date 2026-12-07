"use client";

import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
import { brandingResponseError } from "../lib/platform-branding-api";

type Props = {
  assetId: string;
  label: string;
};

export function BrandingAssetPreview({ assetId, label }: Props) {
  const { authFetch } = useAuth();

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    async function loadImage() {
      setLoading(true);
      setError(null);
      setImageUrl(null);

      try {
        const response = await authFetch(
          `/branding/assets/platform/${encodeURIComponent(assetId)}/preview`,
        );

        if (!response.ok) {
          throw new Error(await brandingResponseError(response));
        }

        const blob = await response.blob();

        if (!["image/png", "image/webp"].includes(blob.type)) {
          throw new Error("Unsupported branding image response.");
        }

        if (!active) return;

        objectUrl = URL.createObjectURL(blob);
        setImageUrl(objectUrl);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load image preview.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadImage();

    return () => {
      active = false;

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [assetId, authFetch]);

  return (
    <div className="mt-3 rounded-md border border-stone-200 bg-stone-50 p-3">
      {loading && (
        <p className="text-xs text-stone-500">Loading image preview...</p>
      )}

      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}

      {imageUrl && (
        // Blob URL is created from the authenticated API response.
        <img
          src={imageUrl}
          alt={`${label} preview`}
          className="max-h-40 w-full object-contain"
        />
      )}
    </div>
  );
}
