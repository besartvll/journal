"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { API_BASE_URL } from "../lib/api-client";
import { useAuth } from "../lib/auth";

export function MaintenanceGate({ children }: { children: React.ReactNode }) {
  const { activeRole } = useAuth();
  const path = usePathname();
  const [mode, setMode] = useState<{
    enabled: boolean;
    message: string;
  } | null>(null);
  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/maintenance/status`, {
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        if (response.ok) {
          const data = await response.json();
          if (active) setMode(data);
        }
      } catch {
        /* API errors remain visible in the page; do not invent maintenance state. */
      }
    };
    void check();
    const timer = setInterval(() => void check(), 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [path]);
  if (
    mode?.enabled &&
    activeRole !== "SYSTEM_ADMINISTRATOR" &&
    path !== "/login" &&
    path !== "/workspace"
  ) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-stone-50 p-6">
        <section
          className="max-w-xl rounded-xl border bg-white p-8"
          role="status"
        >
          <h1 className="text-2xl font-semibold">Platform maintenance</h1>
          <p className="my-5 whitespace-pre-wrap">{mode.message}</p>
          <p className="text-sm text-stone-600">
            Access will return automatically when maintenance ends.
          </p>
          <a className="mt-5 block text-moss underline" href="/login">
            Administrator sign in
          </a>
        </section>
      </main>
    );
  }
  return children;
}
