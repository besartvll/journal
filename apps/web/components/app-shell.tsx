"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BookOpen,
  ClipboardCheck,
  FileText,
  Gauge,
  History,
  LogOut,
  Mail,
  PenLine,
  Search,
  Settings,
  Shield,
  UserCog,
  Users,
} from "lucide-react";
import { PERMISSIONS } from "@jms/shared";
import { useProtectedRoute } from "../lib/auth";

const nav = [
  {
    href: "/",
    label: "Dashboard",
    icon: Gauge,
    permission: [
      PERMISSIONS.manuscriptsReadOwn,
      PERMISSIONS.manuscriptsReadAssigned,
      PERMISSIONS.manuscriptsReadAll,
      PERMISSIONS.auditRead,
      PERMISSIONS.productionView,
    ],
    group: "Workspace",
    order: 1,
  },
  {
    href: "/manuscripts",
    label: "Manuscripts",
    icon: FileText,
    permission: [
      PERMISSIONS.manuscriptsReadOwn,
      PERMISSIONS.manuscriptsReadAssigned,
      PERMISSIONS.manuscriptsReadAll,
    ],
    group: "Manuscripts",
    order: 2,
  },
  {
    href: "/manuscripts/new",
    label: "Submit",
    icon: PenLine,
    permission: [PERMISSIONS.manuscriptsCreate, PERMISSIONS.manuscriptsSubmit],
    group: "Manuscripts",
    order: 3,
  },
  {
    href: "/editor/review-schedule",
    label: "Review schedule",
    icon: ClipboardCheck,
    permission: [PERMISSIONS.reviewsViewAssigned, PERMISSIONS.reviewersInvite],
    group: "Editorial",
    order: 4,
  },
  {
    href: "/editor/communications",
    label: "Communications",
    icon: Mail,
    permission: PERMISSIONS.communicationsView,
    group: "Editorial",
    order: 5,
  },
  {
    href: "/admin/users",
    label: "Users",
    icon: Users,
    permission: PERMISSIONS.usersView,
    group: "Administration",
    order: 6,
  },
  {
    href: "/admin/roles",
    label: "Roles",
    icon: UserCog,
    permission: PERMISSIONS.rolesView,
    group: "Administration",
    order: 7,
  },
  {
    href: "/admin/settings",
    label: "Settings",
    icon: Settings,
    permission: PERMISSIONS.settingsView,
    group: "Administration",
    order: 8,
  },
  {
    href: "/admin/audit-log",
    label: "Audit",
    icon: History,
    permission: PERMISSIONS.auditRead,
    group: "Administration",
    order: 9,
  },
] as const;

export type NavigationItem = (typeof nav)[number];

export function AppShell({
  children,
  title,
  crumb,
  requiredPermission,
}: {
  children: React.ReactNode;
  title: string;
  crumb?: string;
  requiredPermission?: string | readonly string[];
}) {
  const {
    user,
    activeRole,
    loading,
    denied,
    hasPermission,
    logout,
    setActiveRole,
  } = useProtectedRoute(requiredPermission);
  const pathname = usePathname();
  const router = useRouter();

  if (loading || !user) {
    return (
      <main className="grid min-h-screen place-items-center bg-stone-100 px-4">
        <section className="w-full max-w-sm bg-white p-6 shadow-sm">
          <p className="text-sm font-semibold text-stone-950">
            Checking secure session
          </p>
          <div className="mt-4 h-2 overflow-hidden rounded bg-stone-100">
            <div className="h-full w-1/2 rounded bg-moss" />
          </div>
        </section>
      </main>
    );
  }

  if (denied) {
    return (
      <AccessState
        title="Access denied"
        body="Your active role does not include the permission required for this workspace."
      />
    );
  }

  const visibleNav = nav
    .filter((item) => hasPermission(item.permission))
    .sort((left, right) => left.order - right.order);

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-stone-200 bg-white lg:block">
        <div className="flex h-16 items-center gap-3 border-b border-stone-200 px-5">
          <div className="grid size-9 place-items-center rounded-md bg-moss text-white">
            <BookOpen size={19} />
          </div>
          <div>
            <p className="text-sm font-semibold text-stone-950">
              JEA Editorial
            </p>
            <p className="text-xs text-stone-500">Journal operations</p>
          </div>
        </div>
        <nav className="grid gap-1 p-3" aria-label="Primary navigation">
          {visibleNav.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium ${
                  active
                    ? "bg-stone-900 text-white"
                    : "text-stone-700 hover:bg-stone-100"
                }`}
              >
                <item.icon size={17} />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-10 flex min-h-16 items-center justify-between border-b border-stone-200 bg-white/95 px-4 backdrop-blur md:px-8">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              {crumb ?? "Journal of Economy and its Applications"}
            </p>
            <h1 className="text-xl font-semibold text-stone-950">{title}</h1>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden w-80 items-center gap-2 rounded-md border border-stone-300 bg-white px-3 py-2 md:flex">
              <Search size={16} className="text-stone-500" />
              <input
                className="border-0 p-0 focus:ring-0"
                aria-label="Global search"
                placeholder="Search manuscripts, authors, reviewers"
              />
            </div>
            {user.roles.length > 1 ? (
              <select
                aria-label="Active workspace role"
                value={activeRole ?? ""}
                onChange={(event) => setActiveRole(event.target.value)}
                className="hidden w-52 md:block"
              >
                {user.roles.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            ) : (
              <div className="hidden items-center gap-2 rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-700 md:flex">
                <Shield size={16} />
                {activeRole ?? "No role"}
              </div>
            )}
            <button
              className="grid size-10 place-items-center rounded-md border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
              aria-label="Alerts"
            >
              <Bell size={18} />
            </button>
            <button
              className="grid size-10 place-items-center rounded-md bg-moss text-sm font-bold text-white"
              aria-label={`Account for ${user.fullName}`}
              title={user.fullName}
            >
              {initials(user.fullName)}
            </button>
            <button
              className="grid size-10 place-items-center rounded-md border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
              aria-label="Logout"
              onClick={() => {
                void logout().then(() => router.replace("/login"));
              }}
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <main className="px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
}

function AccessState({ title, body }: { title: string; body: string }) {
  return (
    <main className="grid min-h-screen place-items-center bg-stone-100 px-4">
      <section className="w-full max-w-md bg-white p-6 shadow-sm">
        <div className="grid size-10 place-items-center rounded-md bg-red-700 text-white">
          <Shield size={18} />
        </div>
        <h1 className="mt-4 text-xl font-semibold text-stone-950">{title}</h1>
        <p className="mt-2 text-sm text-stone-600">{body}</p>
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

function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function Metric({
  label,
  value,
  detail,
  tone = "neutral",
}: {
  label: string;
  value: string | number;
  detail: string;
  tone?: "red" | "yellow" | "green" | "neutral";
}) {
  const border =
    tone === "red"
      ? "border-l-red-600"
      : tone === "yellow"
        ? "border-l-amber-500"
        : tone === "green"
          ? "border-l-emerald-600"
          : "border-l-stone-300";
  return (
    <section className={`border-l-4 ${border} bg-white p-4 shadow-sm`}>
      <p className="text-sm text-stone-500">{label}</p>
      <p className="mt-2 text-3xl font-semibold text-stone-950">{value}</p>
      <p className="mt-1 text-sm text-stone-600">{detail}</p>
    </section>
  );
}

export function DataTable({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden border border-stone-200 bg-white shadow-sm">
      {children}
    </div>
  );
}
