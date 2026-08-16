"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../lib/auth";

export default function WorkspaceEntryPage() {
  const { loading, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) router.replace(user.redirectTo);
    if (!loading && !user) router.replace("/login");
  }, [loading, router, user]);

  return (
    <main className="grid min-h-screen place-items-center bg-stone-100">
      <p className="text-sm font-medium text-stone-700">
        Opening your workspace...
      </p>
    </main>
  );
}
