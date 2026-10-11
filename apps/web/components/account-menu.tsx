"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  LogOut,
  Repeat2,
  Settings,
  UserRound,
} from "lucide-react";

type AccountMenuProps = {
  fullName: string;
  onLogout: () => Promise<void>;
};

export function AccountMenu({
  fullName,
  onLogout,
}: AccountMenuProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);

    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const initials = fullName
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  async function signOut() {
    if (signingOut) return;

    setSigningOut(true);

    try {
      await onLogout();
      setOpen(false);
      router.replace("/login");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="grid size-10 place-items-center rounded-md bg-moss text-sm font-bold text-white"
      >
        {initials || "U"}
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Account"
          className="absolute right-0 top-12 z-50 w-64 rounded-md border border-stone-200 bg-white p-2 shadow-lg"
        >
          <div className="border-b border-stone-200 px-3 py-3">
            <p className="text-sm font-semibold text-stone-950">
              {fullName}
            </p>
            <p className="text-xs text-stone-500">
              Account management
            </p>
          </div>

          <Link
            href="/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="mt-2 flex items-center gap-3 rounded-md px-3 py-2 text-sm text-stone-700 hover:bg-stone-100"
          >
            <UserRound size={17} />
            My Profile
          </Link>

          <Link
            href="/my-settings"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-stone-700 hover:bg-stone-100"
          >
            <Settings size={17} />
            My Settings
          </Link>

          <Link
            href="/workspace"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-stone-700 hover:bg-stone-100"
          >
            <Repeat2 size={17} />
            Switch Workspace
          </Link>

          <div className="my-2 border-t border-stone-200" />

          <button
            type="button"
            role="menuitem"
            disabled={signingOut}
            onClick={() => void signOut()}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-stone-700 hover:bg-stone-100 disabled:opacity-50"
          >
            <LogOut size={17} />
            {signingOut ? "Signing out..." : "Sign Out"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
