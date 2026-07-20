import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export default function AccessDeniedPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-stone-100 px-4">
      <section className="w-full max-w-md bg-white p-6 shadow-sm">
        <div className="grid size-10 place-items-center rounded-md bg-red-700 text-white">
          <ShieldAlert size={18} />
        </div>
        <h1 className="mt-4 text-xl font-semibold text-stone-950">
          Access denied
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          Your active role does not include the permission required for that
          workspace.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex rounded-md bg-moss px-4 py-2 text-sm font-semibold text-white"
        >
          Back to dashboard
        </Link>
      </section>
    </main>
  );
}
