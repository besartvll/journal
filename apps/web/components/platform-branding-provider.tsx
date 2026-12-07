"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { apiBase } from "../lib/auth";
import {
  type BrandingColors,
  type BrandingConfig,
  isValidBrandingConfig,
} from "../lib/platform-branding-api";

const DEFAULT_COLORS: BrandingColors = {
  primary: "#042B4A",
  secondary: "#123E5C",
  accent: "#08748C",
  surface: "#F5F7F8",
  text: "#17212B",
};

const CSS_VARIABLES: Record<keyof BrandingColors, string> = {
  primary: "--brand-primary",
  secondary: "--brand-secondary",
  accent: "--brand-accent",
  surface: "--brand-surface",
  text: "--brand-text",
};

const PublishedBrandingContext = createContext<BrandingConfig | null>(null);

export function usePublishedBranding() {
  return useContext(PublishedBrandingContext);
}

export function publishedAssetUrl(assetId: string) {
  return `/branding-assets/${encodeURIComponent(assetId)}`;
}

export function PlatformBrandingProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [published, setPublished] = useState<BrandingConfig | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    for (const key of Object.keys(CSS_VARIABLES) as Array<
      keyof BrandingColors
    >) {
      document.documentElement.style.setProperty(
        CSS_VARIABLES[key],
        DEFAULT_COLORS[key],
      );
    }

    async function loadPublishedBranding() {
      try {
        const response = await fetch(`${apiBase}/branding/platform`, {
          method: "GET",
          signal: controller.signal,
        });

        if (!response.ok) return;

        const config: unknown = await response.json();

        if (controller.signal.aborted || !isValidBrandingConfig(config)) return;

        setPublished(config);

        for (const key of Object.keys(CSS_VARIABLES) as Array<
          keyof BrandingColors
        >) {
          document.documentElement.style.setProperty(
            CSS_VARIABLES[key],
            config.colors[key],
          );
        }

        if (config.assets?.faviconFileId) {
          const href = publishedAssetUrl(config.assets.faviconFileId);

          let favicon = document.querySelector<HTMLLinkElement>(
            'link[data-ilirias-branding-favicon="true"]',
          );

          if (!favicon) {
            favicon = document.createElement("link");
            favicon.rel = "icon";
            favicon.dataset.iliriasBrandingFavicon = "true";
            document.head.appendChild(favicon);
          }

          favicon.href = href;
        }
      } catch {
        // Preserve default institutional branding if the API is unavailable.
      }
    }

    void loadPublishedBranding();

    return () => {
      controller.abort();
    };
  }, []);

  return (
    <PublishedBrandingContext.Provider value={published}>
      {children}
    </PublishedBrandingContext.Provider>
  );
}
