import { z } from "zod";
import { CurrencySchema, IdSchema, IsoDateSchema, paginated } from "./common";

export const ApprovalStatusSchema = z.enum(["pending", "approved", "rejected"]);
export type ApprovalStatus = z.infer<typeof ApprovalStatusSchema>;

export const PolicyCheckSchema = z.object({
  rule: z.string(),
  passed: z.boolean(),
  detail: z.string().nullish(),
});
export type PolicyCheck = z.infer<typeof PolicyCheckSchema>;

export const ApprovalSchema = z.object({
  id: IdSchema,
  quotation_id: IdSchema,
  rfq_id: IdSchema.nullish(),
  rfq_title: z.string().nullish(),
  supplier_business_name: z.string().nullish(),
  amount: z.number(),
  currency: CurrencySchema,
  status: ApprovalStatusSchema,
  policy_checks: z.array(PolicyCheckSchema).default([]),
  requested_by: z.string().nullish(),
  requested_at: IsoDateSchema,
  decided_at: IsoDateSchema.nullish(),
  decided_by: z.string().nullish(),
  comment: z.string().nullish(),
  reason: z.string().nullish(),
  purchase_order_id: IdSchema.nullish(),
});
export type Approval = z.infer<typeof ApprovalSchema>;

export const ApprovalListSchema = paginated(ApprovalSchema);

export const ApproveSchema = z.object({ comment: z.string().trim().max(500).default("") });
export const RejectSchema = z.object({ reason: z.string().trim().min(3, "Give a reason (min 3 characters)").max(500) });

export const PurchaseOrderSchema = z.object({
  id: IdSchema,
  po_number: z.string().nullish(),
  rfq_id: IdSchema,
  quotation_id: IdSchema,
  approval_id: IdSchema,
  buyer_business_id: IdSchema,
  supplier_business_id: IdSchema,
  supplier_business_name: z.string().nullish(),
  total_amount: z.number(),
  currency: CurrencySchema,
  status: z.string(),
  audit_log_id: IdSchema.nullish(),
  created_at: IsoDateSchema,
});
export type PurchaseOrder = z.infer<typeof PurchaseOrderSchema>;

export const PurchaseOrderListSchema = paginated(PurchaseOrderSchema);
