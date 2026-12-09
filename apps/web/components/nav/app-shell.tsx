"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCheck,
  FileText,
  HeartPulse,
  LayoutDashboard,
  Lightbulb,
  Menu,
  PieChart,
  PiggyBank,
  Server,
  Shield,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import type { DataFreshness, HealthStatus, ReadyStatus } from "@/lib/api";
import { getDataFreshness, getHealth, getReady } from "@/lib/api";
import { headerStatus } from "@/lib/header-status";

const GROUPS = [
  {
    label: "Cost",
    links: [
      { href: "/", label: "Overview", icon: LayoutDashboard },
      { href: "/cost", label: "Explorer", icon: PieChart },
      { href: "/forecast", label: "Forecast", icon: TrendingUp },
      { href: "/budget", label: "Budget", icon: Wallet },
      { href: "/anomalies", label: "Anomalies", icon: AlertTriangle },
      { href: "/reports", label: "Reports", icon: FileText },
    ],
  },
  {
    label: "Optimize",
    links: [
      { href: "/resources", label: "Resources", icon: Server },
      { href: "/utilization", label: "Utilization", icon: Activity },
      { href: "/recommendations", label: "Recommendations", icon: Lightbulb },
      { href: "/approvals", label: "Approvals", icon: CheckCheck },
      { href: "/savings", label: "Savings", icon: PiggyBank },
    ],
  },
  {
    label: "Control",
    links: [
      { href: "/policies", label: "Policies", icon: Shield },
      { href: "/system", label: "System", icon: HeartPulse },
      { href: "/ai", label: "Advisor", icon: Sparkles },
    ],
  },
];

function isCurrent(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Primary" className="flex flex-col gap-5">
      {GROUPS.map((group) => (
        <div key={group.label}>
          <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-sidebar-foreground/45">
            {group.label}
          </p>
          <ul className="mt-1 space-y-0.5">
            {group.links.map((link) => {
              const current = isCurrent(pathname, link.href);
              const Icon = link.icon;
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={current ? "page" : undefined}
                    onClick={onNavigate}
                    className={`flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors ${
                      current
                        ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                        : "text-sidebar-foreground/75 hover:bg-white/5 hover:text-sidebar-foreground"
                    }`}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    {link.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === pathname;
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [ready, setReady] = useState<ReadyStatus | null>(null);
  const [freshness, setFreshness] = useState<DataFreshness | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenPath(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getHealth(), getReady()])
      .then(([healthStatus, readyStatus]) => {
        if (!cancelled) {
          setHealth(healthStatus);
          setReady(readyStatus);
          setOffline(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOffline(true);
        }
      });
    getDataFreshness()
      .then((value) => {
        if (!cancelled) setFreshness(value);
      })
      .catch(() => {
        if (!cancelled) setFreshness(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const statusText = headerStatus(offline, health, ready, freshness);

  return (
    <div className="flex min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2 focus:shadow"
      >
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex">
        <div className="flex h-16 items-center gap-2.5 px-4">
          <span className="grid size-8 place-items-center rounded-lg bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground">
            CC
          </span>
          <span className="leading-tight">
            <span className="block text-sm font-semibold">Cloud Cost Lab</span>
            <span className="block text-[11px] text-sidebar-foreground/55">GCP FinOps</span>
          </span>
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          <NavLinks pathname={pathname} />
        </div>
      </aside>

      {open ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-foreground/40"
            onClick={() => setOpenPath(null)}
          />
          <aside id="mobile-nav" className="relative flex h-full w-72 flex-col bg-sidebar text-sidebar-foreground shadow-xl">
            <div className="flex h-16 items-center justify-between px-4">
              <span className="text-sm font-semibold">Cloud Cost Lab</span>
              <button
                type="button"
                className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-white/10"
                onClick={() => setOpenPath(null)}
                aria-label="Close menu"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 pb-6">
              <NavLinks pathname={pathname} onNavigate={() => setOpenPath(null)} />
            </div>
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border/80 bg-background/80 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-card md:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpenPath(pathname)}
          >
            <Menu className="size-4" />
            <span className="sr-only">Open navigation</span>
          </button>
          <p className="hidden text-sm text-muted-foreground md:block">
            Cost, utilization, and approval in one place
          </p>
          <Link
            href="/system"
            aria-label={`${statusText}. Open system status`}
            className="ml-auto inline-flex min-h-11 items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <span
              className={`size-2 rounded-full ${offline ? "bg-rose-500" : "bg-emerald-500"}`}
              aria-hidden="true"
            />
            {statusText}
          </Link>
        </header>
        <div id="main-content" className="flex-1">
          {children}
        </div>
      </div>
    </div>
  );
}
