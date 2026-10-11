"use client";

import { useEffect } from "react";
import { apiBase } from "../lib/auth";
import {
  type BrandingColors,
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

function applyBrandingColors(colors: BrandingColors) {
  const root = document.documentElement;

  for (const key of Object.keys(CSS_VARIABLES) as Array<
    keyof BrandingColors
  >) {
    root.style.setProperty(CSS_VARIABLES[key], colors[key]);
  }
}

export function PlatformBrandingProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  useEffect(() => {
    const controller = new AbortController();

    applyBrandingColors(DEFAULT_COLORS);

    async function loadPublishedBranding() {
      try {
        const response = await fetch(
          `${apiBase}/branding/platform`,
          {
            method: "GET",
            signal: controller.signal,
          },
        );

        if (!response.ok) {
          throw new Error("Unable to load published branding.");
        }

        const body = await response.text();

        if (controller.signal.aborted) return;

        if (!body.trim()) return;

        const config: unknown = JSON.parse(body);

        if (isValidBrandingConfig(config)) {
          applyBrandingColors(config.colors);
        }
      } catch {
        // Keep institutional defaults if the API is unavailable.
      }
    }

    void loadPublishedBranding();

    return () => {
      controller.abort();
    };
  }, []);

  return <>{children}</>;
}
