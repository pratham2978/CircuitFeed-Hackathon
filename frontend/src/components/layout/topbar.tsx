"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/components/auth/auth-provider";
import { anyMocked, config } from "@/lib/config";
import { healthApi } from "@/lib/api";
import { useApi } from "@/lib/hooks/use-api";
import { AccountMenu } from "./account-menu";
import { NAV_ITEMS, isActive } from "./nav-config";
import { SidebarBrand, SidebarFooter, SidebarNav } from "./sidebar";

function HealthIndicator() {
  const { data, error } = useApi(() => healthApi.get(), []);
  const up = !!data && !error;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex items-center gap-2 text-xs text-slate-400" data-testid="api-health-indicator">
          <span className={`h-1.5 w-1.5 rounded-full ${up ? "bg-emerald-400 animate-pulse-dot" : error ? "bg-red-400" : "bg-slate-500"}`} />
          <span className="hidden sm:inline">{up ? `API ${data.version}` : error ? "API unreachable" : "Checking…"}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent>GET /api/v1/health {error ? `— ${error}` : ""}</TooltipContent>
    </Tooltip>
  );
}

export function Topbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { activeBusiness } = useAuth();
  const current = NAV_ITEMS.find((i) => isActive(pathname, i.href));
  const bizName = activeBusiness?.name ?? "Kavach";

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-paper/85 px-3 backdrop-blur-md sm:gap-3 sm:px-6" data-testid="app-topbar">
      <Button variant="ghost" size="icon" className="shrink-0 lg:hidden" onClick={() => setOpen(true)} data-testid="mobile-nav-toggle" aria-label="Open navigation">
        <Menu />
      </Button>
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <span className="hidden max-w-[200px] truncate text-slate-500 sm:inline" data-testid="topbar-business-name">{bizName}</span>
        <span className="hidden text-slate-700 sm:inline">/</span>
        <span className="truncate font-medium text-slate-100" data-testid="topbar-page-title">{current?.label ?? "Kavach"}</span>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
        {anyMocked() && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Badge tone="warning" data-testid="mock-data-badge">
                  {config.allMocked ? "Mock data" : (
                    <>
                      <span className="sm:hidden">Hybrid</span>
                      <span className="hidden sm:inline">Hybrid · Simulated procurement</span>
                    </>
                  )}
                </Badge>
              </span>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              {config.allMocked
                ? "All endpoints are simulated via src/lib/mocks."
                : `Live: businesses, agents, api-keys, health. Simulated via src/lib/mocks: ${config.mockedResources.join(", ")}.`}
            </TooltipContent>
          </Tooltip>
        )}
        <AccountMenu />
        <HealthIndicator />
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="px-3 py-4" data-testid="mobile-nav-sheet">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarBrand />
          <div className="mt-7 flex-1 overflow-y-auto">
            <SidebarNav onNavigate={() => setOpen(false)} />
          </div>
          <SidebarFooter onSwitch={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </header>
  );
}
