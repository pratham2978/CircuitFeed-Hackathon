"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { useAuth } from "@/components/auth/auth-provider";
import { humanize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { KavachMark } from "./kavach-mark";
import { NAV_GROUPS, NAV_ITEMS, isActive } from "./nav-config";

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-5" data-testid="sidebar-nav">
      {NAV_GROUPS.map((group) => (
        <div key={group.id}>
          <p className="mb-1.5 px-3.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">{group.label}</p>
          <ul className="flex flex-col gap-0.5">
            {NAV_ITEMS.filter((i) => i.group === group.id).map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href} className="relative">
                  {active && (
                    <motion.span layoutId="nav-active" className="absolute inset-0 rounded-full bg-ink shadow-tactile" transition={{ type: "spring", stiffness: 500, damping: 40 }} />
                  )}
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    data-testid={item.testId}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex h-9 items-center gap-2.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors",
                      active ? "text-white" : "text-zinc-600 hover:bg-[#EFECE3] hover:text-ink",
                    )}
                  >
                    <item.icon className={cn("h-4 w-4", active ? "text-lime" : "text-zinc-400")} />
                    {item.label}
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

export function SidebarBrand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-2" data-testid="sidebar-brand-link">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#C5E81F] bg-lime shadow-candy">
        <KavachMark className="h-5 w-5 text-ink" />
      </span>
      <div className="leading-tight">
        <p className="font-display text-xl font-medium tracking-tight text-ink">Kavach</p>
        <p className="text-[10px] text-zinc-500">Agentic Commerce Network</p>
      </div>
    </Link>
  );
}

export function SidebarFooter({ onSwitch }: { onSwitch?: () => void }) {
  const { activeBusiness, businesses, openWorkspaceSelector } = useAuth();
  const name = activeBusiness?.name ?? "Kavach Workspace";
  const subtitle = activeBusiness
    ? `${activeBusiness.location} · ${humanize(activeBusiness.category)}`
    : "Active workspace";
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "KV";

  const content = (
    <>
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#FCA598] bg-coral-soft text-xs font-bold text-[#991B1B] shadow-candy">
        {initials}
      </div>
      <div className="min-w-0 leading-tight">
        <p className="truncate text-xs font-medium text-slate-100" data-testid="sidebar-business-name">{name}</p>
        <p className="truncate text-[11px] text-slate-500">{subtitle}</p>
      </div>
    </>
  );

  if (businesses.length > 1) {
    return (
      <button
        type="button"
        onClick={() => {
          onSwitch?.();
          openWorkspaceSelector();
        }}
        className="flex w-full items-center gap-2.5 rounded-2xl border border-border bg-paper p-2.5 text-left transition-colors hover:bg-[#EFECE3]"
        data-testid="sidebar-business-card"
      >
        {content}
      </button>
    );
  }

  return (
    <div className="flex w-full items-center gap-2.5 rounded-2xl border border-border bg-paper p-2.5 text-left" data-testid="sidebar-business-card">
      {content}
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-border bg-white px-3 py-5 lg:flex" data-testid="app-sidebar">
      <SidebarBrand />
      <div className="mt-7 flex-1 overflow-y-auto scrollbar-thin">
        <SidebarNav />
      </div>
      <SidebarFooter />
    </aside>
  );
}
