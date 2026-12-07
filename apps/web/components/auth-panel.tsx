"use client";
import type { ReactNode } from "react";
import { usePlatformIdentity } from "./platform-identity-provider";
import { SidebarBrandLogo } from "./sidebar-brand-logo";

function AuthBrandLogo() {
  return (
    <div className="w-full max-w-[400px]">
      <SidebarBrandLogo variant="auth" />
    </div>
  );
}

export function AuthPanel({
  title,
  children,
  variant = "default",
}: {
  title: string;
  children: ReactNode;
  variant?: "default" | "login";
}) {
  const identity = usePlatformIdentity();
  if (variant === "login") {
    return (
      <main className="min-h-screen bg-[var(--brand-surface)] px-4 py-8 lg:px-8">
        <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm lg:grid-cols-[1.1fr_0.9fr]">
          <section className="hidden bg-[var(--brand-primary)] p-12 text-white lg:flex lg:flex-col lg:justify-between">
            <div>
              <AuthBrandLogo />

              <div className="mt-16 max-w-lg">
                <h2 className="text-4xl font-semibold leading-tight">
                  Manage the complete scholarly publishing workflow in one
                  place.
                </h2>
                <p className="mt-6 text-base leading-7 text-white/80">
                  From manuscript submission and peer review to editorial
                  decisions, production, DOI allocation and publication.
                </p>
              </div>
            </div>

            <p className="text-xs tracking-[0.04em] text-white/55">
              &copy; All rights reserved by{" "}
              <span className="font-semibold uppercase tracking-[0.08em] text-white/80">
                {identity.institutionName}
              </span>
            </p>
          </section>

          <section className="flex items-center justify-center p-6 sm:p-10 lg:p-14">
            <div className="w-full max-w-md">
              <div className="mb-8 lg:hidden">
                <AuthBrandLogo />
              </div>

              <h1 className="text-3xl font-semibold text-stone-950">{title}</h1>
              <p className="mt-2 text-sm leading-6 text-stone-600">
                {identity.platformName} — Sign in to access your journal
                workspace.
              </p>

              <div className="mt-8">{children}</div>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[var(--brand-surface)] px-4 py-10">
      <section className="w-full max-w-md bg-white p-6 shadow-sm">
        <div className="mb-6">
          <AuthBrandLogo />
          <p className="mt-3 text-sm text-stone-600">{identity.platformName}</p>
          <h1 className="mt-5 text-xl font-semibold text-stone-950">{title}</h1>
        </div>

        {children}
      </section>
    </main>
  );
}
