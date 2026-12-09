"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/shared/page-header";
import { SegmentedControl } from "@/components/shared/filters";
import { EmptyState, ErrorState, ListSkeleton, SimulatedNotice } from "@/components/shared/states";
import { isMocked } from "@/lib/config";
import { PurchaseOrdersTable } from "./purchase-orders-table";
import { RfqDetail } from "./rfq-detail";
import { RfqForm } from "./rfq-form";
import { RfqList } from "./rfq-list";
import { purchaseOrdersApi, rfqsApi } from "@/lib/api";
import { useApi } from "@/lib/hooks/use-api";
import type { RfqDirection } from "@/lib/schemas";

export function ProcurementView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selectedId = params.get("rfq");
  const [direction, setDirection] = useState<RfqDirection>("outbound");
  const [createOpen, setCreateOpen] = useState(false);
  const livePoll = isMocked("/rfqs") ? undefined : 8000;
  const rfqs = useApi(() => rfqsApi.list(direction), [direction], { pollIntervalMs: livePoll });
  const pos = useApi(() => purchaseOrdersApi.list(), [], { pollIntervalMs: isMocked("/purchase-orders") ? undefined : 8000 });

  const select = (id: string) => router.replace(`${pathname}?rfq=${id}`, { scroll: false });

  useEffect(() => {
    if (!rfqs.loading && !selectedId && rfqs.data?.items.length) select(rfqs.data.items[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rfqs.data, rfqs.loading, selectedId]);

  return (
    <>
      <PageHeader
        title="Procurement"
        description="Create RFQs, dispatch them to suppliers, compare quotations and negotiate within policy."
        actions={<Button onClick={() => setCreateOpen(true)} data-testid="new-rfq-btn"><Plus /> New RFQ</Button>}
      />
      {isMocked("/rfqs") && <SimulatedNotice area="RFQs, quotations, negotiation, and purchase orders" />}
      <Tabs defaultValue="rfqs">
        <TabsList>
          <TabsTrigger value="rfqs" data-testid="procurement-tab-rfqs">RFQs</TabsTrigger>
          <TabsTrigger value="orders" data-testid="procurement-tab-orders">Purchase orders {pos.data ? `(${pos.data.total})` : ""}</TabsTrigger>
        </TabsList>
        <TabsContent value="rfqs">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
            <Card className="h-fit overflow-hidden lg:sticky lg:top-20">
              <div className="flex items-center justify-between border-b border-border p-3">
                <SegmentedControl value={direction} onChange={(d) => { setDirection(d); router.replace(pathname, { scroll: false }); }} testId="rfq-direction" options={[{ value: "outbound", label: "Outbound" }, { value: "inbound", label: "Inbound" }]} />
                <span className="text-xs text-slate-500" data-testid="rfq-count">{rfqs.data?.total ?? ""}</span>
              </div>
              <div className="max-h-[70vh] overflow-y-auto scrollbar-thin">
                {rfqs.loading ? <ListSkeleton /> : rfqs.error ? <ErrorState message={rfqs.error} onRetry={rfqs.refetch} /> : (
                  <RfqList rfqs={rfqs.data?.items ?? []} selectedId={selectedId} onSelect={select} />
                )}
              </div>
            </Card>
            {selectedId ? <RfqDetail key={selectedId} rfqId={selectedId} onChanged={() => { rfqs.refetch(); pos.refetch(); }} /> : (
              <Card><EmptyState title="Select an RFQ" description="Pick an RFQ from the list to see quotations and negotiation." /></Card>
            )}
          </div>
        </TabsContent>
        <TabsContent value="orders">
          <Card>{pos.loading && !pos.data ? <ListSkeleton /> : pos.error ? <ErrorState message={pos.error} onRetry={pos.refetch} /> : <PurchaseOrdersTable orders={pos.data?.items ?? []} />}</Card>
        </TabsContent>
      </Tabs>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl" data-testid="new-rfq-dialog">
          <DialogHeader>
            <DialogTitle>New RFQ</DialogTitle>
            <DialogDescription>Creates a draft (POST /rfqs). You choose suppliers when you send it.</DialogDescription>
          </DialogHeader>
          <RfqForm idPrefix="new-rfq" onCreated={(rfq) => { setCreateOpen(false); setDirection("outbound"); rfqs.refetch(); select(rfq.id); }} />
        </DialogContent>
      </Dialog>
    </>
  );
}
