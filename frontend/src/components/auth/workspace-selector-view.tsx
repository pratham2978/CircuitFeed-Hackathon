"use client";

import { ArrowRight, Building2, LogOut, MapPin, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { KavachMark } from "@/components/layout/kavach-mark";
import { StatusBadge } from "@/components/shared/status-badge";
import { humanize } from "@/lib/format";
import { useAuth } from "./auth-provider";

export function WorkspaceSelectorView() {
  const { user, businesses, selectBusiness, openOnboarding, signOut } = useAuth();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-paper px-4 py-10" data-testid="workspace-selector-screen">
      <div className="mb-8 flex w-full max-w-4xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#C5E81F] bg-lime shadow-candy">
            <KavachMark className="h-5 w-5 text-ink" />
          </span>
          <div>
            <p className="font-display text-xl font-medium text-ink">Kavach</p>
            {user?.email && <p className="text-xs text-slate-500">Signed in as {user.email}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={openOnboarding} data-testid="selector-add-business-btn">
            <Plus className="h-4 w-4" /> Register new business
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void signOut()} data-testid="selector-signout-btn">
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>
      </div>

      <div className="w-full max-w-4xl">
        <div className="mb-6">
          <h1 className="font-display text-3xl font-medium tracking-tight text-ink">Choose your workspace</h1>
          <p className="mt-1 text-sm text-slate-500">
            Select which business you want to manage right now. You can switch anytime from the top bar.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2" data-testid="workspace-grid">
          {businesses.map((b) => {
            const initials =
              b.name
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase() ?? "")
                .join("") || "KV";

            return (
              <Card
                key={b.id}
                className="flex flex-col justify-between gap-4 rounded-3xl border border-border bg-white p-5 shadow-card transition-all hover:border-ink/40"
                data-testid={`workspace-card-${b.id}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#FCA598] bg-coral-soft text-sm font-bold text-[#991B1B] shadow-candy">
                        {initials}
                      </div>
                      <div>
                        <h2 className="text-base font-semibold text-ink">{b.name}</h2>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                          <MapPin className="h-3 w-3" /> {b.location}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={b.verification_status} />
                  </div>

                  {b.description && <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-500">{b.description}</p>}

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-paper px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                      <Building2 className="h-3 w-3" /> {humanize(b.category)}
                    </span>
                    {b.role && (
                      <span className="rounded-full border border-border bg-paper px-2.5 py-0.5 text-[11px] font-medium capitalize text-slate-600">
                        {b.role}
                      </span>
                    )}
                  </div>
                </div>

                <Button onClick={() => selectBusiness(b.id)} className="w-full" data-testid={`select-workspace-btn-${b.id}`}>
                  Open workspace <ArrowRight />
                </Button>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}

