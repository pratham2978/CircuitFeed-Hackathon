"use client";

import { ArrowLeftRight, Building2, ChevronDown, LogOut, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/components/auth/auth-provider";
import { humanize } from "@/lib/format";

export function AccountMenu() {
  const { user, activeBusiness, businesses, openWorkspaceSelector, openOnboarding, signOut } = useAuth();
  if (!activeBusiness) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="secondary"
          size="sm"
          className="h-8 gap-1.5 rounded-full px-3 text-xs"
          data-testid="account-menu-trigger"
        >
          <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span className="max-w-[84px] truncate sm:max-w-[150px]">{activeBusiness.name}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64" data-testid="account-menu-content">
        <DropdownMenuLabel className="flex flex-col gap-0.5 py-2">
          <span className="truncate text-xs font-semibold text-ink">{activeBusiness.name}</span>
          <span className="truncate text-[11px] font-normal text-slate-500">
            {humanize(activeBusiness.category)} · {activeBusiness.location}
          </span>
          {user?.email && <span className="mt-1 truncate text-[11px] font-normal text-slate-400">{user.email}</span>}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {businesses.length > 1 && (
          <DropdownMenuItem onClick={openWorkspaceSelector} data-testid="account-switch-workspace-btn">
            <ArrowLeftRight className="h-3.5 w-3.5 text-slate-500" />
            Switch business workspace
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={openOnboarding} data-testid="account-add-business-btn">
          <Plus className="h-3.5 w-3.5 text-slate-500" />
          Register another business
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => void signOut()}
          className="text-red-600 focus:bg-red-50 focus:text-red-700"
          data-testid="account-signout-btn"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

