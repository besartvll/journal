"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BookOpen,
  ClipboardCheck,
  FileText,
  Gauge,
  History,
  Mail,
  PenLine,
  Search,
  Settings,
  UserCog,
  UserRound,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useProtectedRoute } from "../lib/auth";
import { AccountMenu } from "./account-menu";
import {
  findRouteMetadata,
  hasAnyPermission,
  NAVIGATION,
  type NavigationConfig,
} from "../lib/workspaces";

const NAV_ICONS: Record<NavigationConfig["icon"], LucideIcon> = {
  dashboard: Gauge,
  profile: UserRound,
  journals: BookOpen,
  manuscripts: FileText,
  submit: PenLine,
  schedule: ClipboardCheck,
  communications: Mail,
  users: Users,
  roles: UserCog,
  settings: Settings,
  audit: History,
};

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
    authFetch,
    logout,
  } = useProtectedRoute(requiredPermission);
  const pathname = usePathname();
  const router = useRouter();
  const [workspaceTarget, setWorkspaceTarget] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<{
    items: Array<{
      id: string;
      title: string;
      body: string;
      readAt: string | null;
      createdAt: string;
    }>;
    unread: number;
  }>({ items: [], unread: 0 });
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const routeMetadata = findRouteMetadata(pathname);
  const workspaceDenied = Boolean(
    !workspaceTarget &&
    routeMetadata &&
    activeRole &&
    !routeMetadata.workspace.includes(activeRole as never),
  );

  useEffect(() => {
    if (!loading && user && workspaceDenied) {
      router.replace("/access-denied");
    }
  }, [loading, router, user, workspaceDenied]);
  useEffect(() => {
    if (workspaceTarget && pathname === workspaceTarget) {
      setWorkspaceTarget(null);
    }
  }, [pathname, workspaceTarget]);

  useEffect(() => {
    if (!user) return;
    authFetch("/notifications")
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then(setNotifications)
      .catch(() => undefined);
  }, [authFetch, user]);

  if (loading || !user || denied || workspaceDenied) {
    return (
      <main className="grid min-h-screen place-items-center bg-stone-100 px-4">
        <section className="w-full max-w-sm bg-white p-6 shadow-sm">
          <p className="text-sm font-semibold text-stone-950">
            Checking secure session
          </p>
          <div className="mt-4 h-2 overflow-hidden rounded bg-stone-100">
            <div className="h-full w-1/2 rounded bg-[var(--brand-primary)]" />
          </div>
        </section>
      </main>
    );
  }

  const activeJournal =
    user.journals?.find((journal) => journal.id === user.activeJournalId) ??
    null;

  const isSystemAdministrator = activeRole === "SYSTEM_ADMINISTRATOR";

  const visibleNav = NAVIGATION.filter(
    (item) =>
      activeRole &&
      item.workspaces.includes(activeRole as never) &&
      hasAnyPermission(user.permissions, item.requiredPermission) &&
      hasPermission(item.requiredPermission),
  ).sort((left, right) => left.order - right.order);

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-stone-200 bg-white lg:block">
        <div className="flex h-16 items-center gap-3 border-b border-stone-200 px-5">
          <div className="grid size-9 place-items-center rounded-md bg-[var(--brand-primary)] text-white">
            {isSystemAdministrator ? (
              <Settings size={19} />
            ) : (
              <BookOpen size={19} />
            )}
          </div>
          <div>
            <p className="text-sm font-semibold text-stone-950">
              {isSystemAdministrator
                ? "ILIRIAS-MS Administration"
                : activeJournal
                  ? `${activeJournal.shortName} Editorial`
                  : "Editorial Workspace"}
            </p>
            <p className="text-xs text-stone-500">
              {isSystemAdministrator
                ? "Platform management"
                : (activeJournal?.name ?? "Journal operations")}
            </p>
            {!isSystemAdministrator &&
            user.journals &&
            user.journals.length > 1 ? (
              <Link
                href="/workspace"
                className="mt-0.5 inline-block text-xs font-medium text-[var(--brand-accent)] hover:underline"
              >
                Change journal
              </Link>
            ) : null}
          </div>
        </div>
        <nav className="grid gap-1 p-3" aria-label="Primary navigation">
          {visibleNav.map((item) => {
            const Icon = NAV_ICONS[item.icon];
            const active =
              item.activeMatch === "exact"
                ? pathname === item.route
                : pathname === item.route ||
                  pathname.startsWith(`${item.route}/`);
            return (
              <Link
                key={item.id}
                href={item.route}
                className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium ${
                  active
                    ? "bg-[var(--brand-primary)] text-white"
                    : "text-stone-700 hover:bg-stone-100"
                }`}
              >
                <Icon size={17} />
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
              {crumb ?? activeJournal?.name ?? "Journal workspace"}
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
            <div className="relative">
              <button
                className="relative grid size-10 place-items-center rounded-md border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                aria-label="Notifications"
                aria-expanded={notificationsOpen}
                onClick={() => setNotificationsOpen((value) => !value)}
              >
                <Bell size={18} />
                {notifications.unread ? (
                  <span className="absolute right-0.5 top-0.5 grid min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {notifications.unread > 9 ? "9+" : notifications.unread}
                  </span>
                ) : null}
              </button>
              {notificationsOpen ? (
                <div className="absolute right-0 top-12 z-30 w-80 border border-stone-200 bg-white shadow-lg">
                  <p className="border-b border-stone-200 px-4 py-3 text-sm font-semibold text-stone-950">
                    Notifications
                  </p>
                  <div className="max-h-96 overflow-y-auto">
                    {notifications.items.length ? (
                      notifications.items.slice(0, 10).map((item) => (
                        <button
                          key={item.id}
                          className={`block w-full border-b border-stone-100 px-4 py-3 text-left text-sm hover:bg-stone-50 ${item.readAt ? "text-stone-600" : "bg-emerald-50/40 text-stone-950"}`}
                          onClick={() => {
                            if (!item.readAt) {
                              void authFetch(`/notifications/${item.id}/read`, {
                                method: "PATCH",
                                body: "{}",
                              }).then(() =>
                                setNotifications((current) => ({
                                  unread: Math.max(0, current.unread - 1),
                                  items: current.items.map((entry) =>
                                    entry.id === item.id
                                      ? {
                                          ...entry,
                                          readAt: new Date().toISOString(),
                                        }
                                      : entry,
                                  ),
                                })),
                              );
                            }
                          }}
                        >
                          <span className="block font-medium">
                            {item.title}
                          </span>
                          <span className="mt-1 block text-xs text-stone-500">
                            {item.body}
                          </span>
                        </button>
                      ))
                    ) : (
                      <p className="px-4 py-6 text-sm text-stone-600">
                        No notifications.
                      </p>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
            <AccountMenu fullName={user.fullName} onLogout={logout} />
          </div>
        </header>
        <main className="px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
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
