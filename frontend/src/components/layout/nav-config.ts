import { Activity, Bot, CheckCircle2, LayoutDashboard, Network, PlugZap, ShoppingCart, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; testId: string; group: "network" | "commerce" | "platform" };

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, testId: "nav-dashboard", group: "network" },
  { href: "/network", label: "Business Network", icon: Network, testId: "nav-network", group: "network" },
  { href: "/agents", label: "Agent Registry", icon: Bot, testId: "nav-agents", group: "network" },
  { href: "/procurement", label: "Procurement", icon: ShoppingCart, testId: "nav-procurement", group: "commerce" },
  { href: "/approvals", label: "Approvals", icon: CheckCircle2, testId: "nav-approvals", group: "commerce" },
  { href: "/integrations", label: "Agent Integrations", icon: PlugZap, testId: "nav-integrations", group: "platform" },
  { href: "/audit", label: "Audit", icon: Activity, testId: "nav-audit", group: "platform" },
];

export const NAV_GROUPS: { id: NavItem["group"]; label: string }[] = [
  { id: "network", label: "Network" },
  { id: "commerce", label: "Commerce" },
  { id: "platform", label: "Platform" },
];

export const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
