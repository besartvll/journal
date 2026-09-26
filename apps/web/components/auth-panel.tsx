import { BookOpen } from "lucide-react";

export function AuthPanel({
  title,
  children,
  variant = "default",
}: {
  title: string;
  children: React.ReactNode;
  variant?: "default" | "login";
}) {
  if (variant === "login") {
    return (
      <main className="min-h-screen bg-stone-100 px-4 py-8 lg:px-8">
        <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm lg:grid-cols-[1.1fr_0.9fr]">
          <section className="hidden bg-moss p-12 text-white lg:flex lg:flex-col lg:justify-between">
            <div>
              <div className="flex items-center gap-3">
                <div className="grid size-12 place-items-center rounded-xl bg-white/10">
                  <BookOpen size={24} />
                </div>
                <div>
                  <p className="text-sm font-medium text-white/75">
                    Journal Management System
                  </p>
                  <h1 className="text-3xl font-semibold">ILIRIAS</h1>
                </div>
              </div>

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
              © All rights reserved by{" "}
              <span className="font-semibold uppercase tracking-[0.08em] text-white/80">
                ILIRIAS RESEARCH INSTITUTE
              </span>
            </p>
          </section>

          <section className="flex items-center justify-center p-6 sm:p-10 lg:p-14">
            <div className="w-full max-w-md">
              <div className="mb-8 lg:hidden">
                <div className="flex items-center gap-3">
                  <div className="grid size-10 place-items-center rounded-md bg-moss text-white">
                    <BookOpen size={19} />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-stone-500">
                      Journal Management System
                    </p>
                    <p className="text-xl font-semibold text-stone-950">
                      IliriasMS
                    </p>
                  </div>
                </div>
              </div>

              <p className="text-sm font-medium text-moss">ILIRIAS</p>
              <h1 className="mt-1 text-3xl font-semibold text-stone-950">
                {title}
              </h1>
              <p className="mt-2 text-sm leading-6 text-stone-600">
                Sign in to access your journal workspace.
              </p>

              <div className="mt-8">{children}</div>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="grid min-h-screen place-items-center bg-stone-100 px-4 py-10">
      <section className="w-full max-w-md bg-white p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-md bg-moss text-white">
            <BookOpen size={19} />
          </div>
          <div>
            <p className="text-sm font-semibold text-stone-950">IliriasMS</p>
            <p className="text-xs text-stone-500">Journal Management System</p>
            <h1 className="mt-1 text-xl font-semibold text-stone-950">
              {title}
            </h1>
          </div>
        </div>

        {children}
      </section>
    </main>
  );
}
