"use client";

import { useState } from "react";
import { Building2, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/page-header";
import { FilterSelect, SearchInput } from "@/components/shared/filters";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { useAuth } from "@/components/auth/auth-provider";
import { BusinessCard } from "./business-card";
import { BusinessDetailSheet } from "./business-detail-sheet";
import { BusinessForm } from "./business-form";
import { businessesApi, errorMessage } from "@/lib/api";
import { config } from "@/lib/config";
import { useApi } from "@/lib/hooks/use-api";
import { useDebounced } from "@/lib/hooks/use-debounced";
import { humanize } from "@/lib/format";
import type { Business } from "@/lib/schemas";

const CATEGORIES = ["produce", "groceries", "logistics", "packaging", "restaurant"].map((c) => ({ value: c, label: humanize(c) }));

function MyBusinessCard({ business, onEdit }: { business: Business; onEdit: () => void }) {
  return (
    <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center" data-testid="my-business-card">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#C5E81F] bg-lime text-ink shadow-candy">
        <Building2 className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-slate-100" data-testid="my-business-name">{business.name}</p>
          <StatusBadge status={business.verification_status} />
        </div>
        <p className="mt-0.5 text-xs text-slate-500">{humanize(business.category)} · {business.location} · {business.contact_email}</p>
      </div>
      <Button variant="secondary" size="sm" onClick={onEdit} data-testid="edit-my-business-btn"><Pencil /> Edit profile</Button>
    </Card>
  );
}

export function NetworkView() {
  const { activeBusiness, reloadBusinesses } = useAuth();
  const me = activeBusiness?.id ?? "";
  const canRead = Boolean(me) || config.allMocked;
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [location, setLocation] = useState("");
  const dq = useDebounced(q);
  const dl = useDebounced(location);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [selected, setSelected] = useState<Business | null>(null);

  const profile = useApi(() => businessesApi.get(me), [me], { enabled: canRead });
  const list = useApi(() => businessesApi.list({ q: dq, category, location: dl, limit: 50 }), [dq, category, dl], { enabled: canRead });

  const register = async (data: Parameters<typeof businessesApi.create>[0]) => {
    try {
      const b = await businessesApi.create(data);
      toast.success("Business registered", { description: `${b.name} is pending verification.` });
      setRegisterOpen(false);
      list.refetch();
      void reloadBusinesses();
    } catch (e) {
      toast.error("Registration failed", { description: errorMessage(e) });
    }
  };

  const update = async (data: Parameters<typeof businessesApi.update>[1]) => {
    try {
      const b = await businessesApi.update(me, data);
      profile.setData(b);
      toast.success("Profile updated");
      setEditOpen(false);
      list.refetch();
      void reloadBusinesses();
    } catch (e) {
      toast.error("Update failed", { description: errorMessage(e) });
    }
  };

  return (
    <>
      <PageHeader
        title="Business Network"
        description="Manage your business profile and discover suppliers and buyers on the Kavach network."
        actions={<Button onClick={() => setRegisterOpen(true)} data-testid="register-business-btn"><Plus /> Register business</Button>}
      />

      {profile.data && <MyBusinessCard business={profile.data} onEdit={() => setEditOpen(true)} />}

      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchInput value={q} onChange={setQ} placeholder="Search businesses, capabilities…" testId="network-search-input" className="sm:max-w-sm sm:flex-1" />
        <FilterSelect value={category} onChange={setCategory} options={CATEGORIES} allLabel="All categories" testId="network-category-filter" />
        <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location" className="sm:w-40" data-testid="network-location-filter" />
        <p className="text-xs text-slate-500 sm:ml-auto" data-testid="network-result-count">{list.data ? `${list.data.total} businesses` : ""}</p>
      </div>

      <div className="mt-4">
        {list.loading && !list.data ? <Card><ListSkeleton rows={4} /></Card> : list.error ? <Card><ErrorState message={list.error} onRetry={list.refetch} /></Card> : !list.data?.items.length ? (
          <Card><EmptyState title="No businesses match" description="Try a different search or clear the filters." testId="network-empty" /></Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="business-grid">
            {list.data.items.map((b, i) => <BusinessCard key={b.id} business={b} index={i} isMe={b.id === me} onOpen={() => setSelected(b)} />)}
          </div>
        )}
      </div>

      <Dialog open={registerOpen} onOpenChange={setRegisterOpen}>
        <DialogContent className="max-w-xl" data-testid="register-business-dialog">
          <DialogHeader>
            <DialogTitle>Register a business</DialogTitle>
            <DialogDescription>POST /businesses — new businesses start as pending verification.</DialogDescription>
          </DialogHeader>
          <BusinessForm idPrefix="register-business" submitLabel="Register business" onSubmit={register} />
        </DialogContent>
      </Dialog>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-xl" data-testid="edit-business-dialog">
          <DialogHeader>
            <DialogTitle>Edit business profile</DialogTitle>
            <DialogDescription>PATCH /businesses/{"{business_id}"} — tenant-scoped to your business.</DialogDescription>
          </DialogHeader>
          {profile.data && <BusinessForm idPrefix="edit-business" initial={profile.data} submitLabel="Save changes" onSubmit={update} />}
        </DialogContent>
      </Dialog>

      <BusinessDetailSheet business={selected} onClose={() => setSelected(null)} />
    </>
  );
}
