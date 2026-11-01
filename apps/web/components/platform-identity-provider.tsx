"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { API_BASE_URL } from "../lib/api-client";

const defaults = {
  platformName: "ILIRIAS Management System",
  institutionName: "ILIRIAS Research Institute",
};
const Identity = createContext(defaults);
export const usePlatformIdentity = () => useContext(Identity);
export function PlatformIdentityProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [identity, setIdentity] = useState(defaults);
  const load = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/platform/identity`, {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return;
      const value = await response.json();
      if (
        typeof value.platformName === "string" &&
        typeof value.institutionName === "string"
      )
        setIdentity(value);
    } catch {
      /* Retain the default identity while offline. */
    }
  }, []);
  useEffect(() => {
    void load();
    window.addEventListener("platform-identity-updated", load);
    window.addEventListener("focus", load);
    return () => {
      window.removeEventListener("platform-identity-updated", load);
      window.removeEventListener("focus", load);
    };
  }, [load]);
  useEffect(() => {
    // Next's route metadata may update after hydration or a workspace transition.
    // Keep the configured platform identity authoritative for the shared title.
    const applyTitle = () => {
      if (document.title !== identity.platformName)
        document.title = identity.platformName;
    };
    applyTitle();
    const observer = new MutationObserver(applyTitle);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
  }, [identity.platformName]);
  return <Identity.Provider value={identity}>{children}</Identity.Provider>;
}
