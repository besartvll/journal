import Link from "next/link";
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
} from "lucide-react";

const nav = [
  { href: "/", label: "Dashboard", icon: Gauge },
  { href: "/manuscripts", label: "Manuscripts", icon: FileText },
  { href: "/manuscripts/new", label: "Submit", icon: PenLine },
  {
    href: "/editor/review-schedule",
    label: "Review schedule",
    icon: ClipboardCheck,
  },
  { href: "/editor/communications", label: "Communications", icon: Mail },
  { href: "/admin/settings", label: "Settings", icon: Settings },
  { href: "/admin/audit-log", label: "Audit", icon: History },
];

export function AppShell({
  children,
  title,
  crumb,
}: {
  children: React.ReactNode;
  title: string;
  crumb?: string;
}) {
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
        <nav className="grid gap-1 p-3">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
            >
              <item.icon size={17} />
              {item.label}
            </Link>
          ))}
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
            <button
              className="grid size-10 place-items-center rounded-md border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
              aria-label="Alerts"
            >
              <Bell size={18} />
            </button>
            <button
              className="grid size-10 place-items-center rounded-md bg-moss text-sm font-bold text-white"
              aria-label="Account"
            >
              ME
            </button>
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
  value: string;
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
