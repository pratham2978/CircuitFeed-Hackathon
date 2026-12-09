"use client";

import { ShoppingCart } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Mono } from "@/components/shared/copy";
import { formatDateTime, formatMoney, shortId } from "@/lib/format";
import type { PurchaseOrder } from "@/lib/schemas";

export function PurchaseOrdersTable({ orders }: { orders: PurchaseOrder[] }) {
  if (!orders.length) return <EmptyState icon={ShoppingCart} title="No purchase orders yet" description="Purchase orders are created when an approval is granted." testId="po-empty" />;
  return (
    <Table data-testid="purchase-orders-table">
      <TableHeader>
        <TableRow>
          <TableHead>PO number</TableHead>
          <TableHead>Supplier</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Approval</TableHead>
          <TableHead>Audit ref</TableHead>
          <TableHead>Created</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {orders.map((po) => (
          <TableRow key={po.id} data-testid={`po-row-${po.id}`}>
            <TableCell className="font-mono text-[12px] text-slate-100">{po.po_number ?? shortId(po.id)}</TableCell>
            <TableCell className="text-slate-200">{po.supplier_business_name ?? shortId(po.supplier_business_id)}</TableCell>
            <TableCell className="tabular text-right font-medium">{formatMoney(po.total_amount, po.currency)}</TableCell>
            <TableCell><StatusBadge status={po.status} /></TableCell>
            <TableCell><Mono>{shortId(po.approval_id)}</Mono></TableCell>
            <TableCell><Mono>{po.audit_log_id ? shortId(po.audit_log_id) : "—"}</Mono></TableCell>
            <TableCell className="whitespace-nowrap text-xs text-slate-400">{formatDateTime(po.created_at)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
