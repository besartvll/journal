import Link from "next/link";
import { Hourglass } from "lucide-react";

export default function AccessPendingPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-stone-100 px-4">
      <section className="w-full max-w-md bg-white p-6 shadow-sm">
        <div className="grid size-10 place-items-center rounded-md bg-stone-800 text-white">
          <Hourglass size={18} />
        </div>
        <h1 className="mt-4 text-xl font-semibold text-stone-950">
          Access pending
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          Your account is active, but no enabled workspace role is assigned yet.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex rounded-md bg-moss px-4 py-2 text-sm font-semibold text-white"
        >
          Return to login
        </Link>
      </section>
    </main>
  );
}
