"use client";

import { useState } from "react";
import {
  publishedAssetUrl,
  usePublishedBranding,
} from "./platform-branding-provider";

export function SidebarBrandLogo({
  variant = "sidebar",
}: {
  variant?: "sidebar" | "auth";
}) {
  const branding = usePublishedBranding();
  const assetId = branding?.assets?.darkLogoFileId;
  const [failedId, setFailedId] = useState<string | null>(null);
  const showLogo = Boolean(assetId && failedId !== assetId);
  const isAuth = variant === "auth";

  return (
    <div
      className={
        isAuth
          ? "flex w-full items-center justify-start bg-[var(--brand-primary)] py-2"
          : "flex h-[60px] w-full items-center justify-center overflow-hidden bg-[#042B4A] px-2"
      }
    >
      {showLogo && assetId ? (
        <img
          key={assetId}
          src={publishedAssetUrl(assetId)}
          alt="ILIRIAS Research Institute"
          width={isAuth ? 400 : 200}
          height={isAuth ? 112 : 56}
          className={
            isAuth
              ? "block h-auto w-full max-w-[400px] object-contain"
              : "block max-h-[56px] w-full max-w-[200px] object-contain"
          }
          onError={() => setFailedId(assetId)}
        />
      ) : (
        <span className="text-sm font-semibold text-white">ILIRIAS</span>
      )}
    </div>
  );
}
