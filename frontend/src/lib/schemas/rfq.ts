import { z } from "zod";
import { CurrencySchema, IdSchema, IsoDateSchema, paginated } from "./common";

export const RfqItemSchema = z.object({
  name: z.string().trim().min(1, "Item name is required"),
  quantity: z.number().positive("Quantity must be positive"),
  unit: z.string().trim().min(1, "Unit is required"),
  notes: z.string().nullish(),
});
export type RfqItem = z.infer<typeof RfqItemSchema>;

// Status values are not enumerated in the contract; unknown values are accepted as strings.
export const RFQ_STATUSES = ["draft", "sent", "quoted", "negotiating", "pending_approval", "awarded", "closed", "cancelled"] as const;
export const RfqStatusSchema = z.union([z.enum(RFQ_STATUSES), z.string()]);

export const RfqRecipientSchema = z.object({
  business_id: IdSchema,
  business_name: z.string().nullish(),
  status: z.string().nullish(),
});

export const RfqSchema = z.object({
  id: IdSchema,
  business_id: IdSchema,
  title: z.string(),
  category: z.string(),
  budget_limit: z.number(),
  currency: CurrencySchema,
  delivery_by: IsoDateSchema,
  delivery_location: z.string(),
  items: z.array(RfqItemSchema),
  status: RfqStatusSchema,
  recipients: z.array(RfqRecipientSchema).default([]),
  quotation_count: z.number().int().nullish(),
  created_at: IsoDateSchema,
});
export type Rfq = z.infer<typeof RfqSchema>;

export const RfqListSchema = paginated(RfqSchema);

export const RfqCreateSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(140),
  category: z.string().trim().min(2, "Category is required"),
  budget_limit: z.number().positive("Budget must be greater than 0"),
  currency: z.string().default("INR"),
  delivery_by: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Enter a valid date"),
  delivery_location: z.string().trim().min(2, "Delivery location is required"),
  items: z.array(RfqItemSchema).min(1, "Add at least one item"),
  supplier_business_ids: z.array(IdSchema).default([]),
});
export type RfqCreate = z.infer<typeof RfqCreateSchema>;

export const RfqSendSchema = z.object({
  supplier_business_ids: z.array(IdSchema).min(1, "Select at least one supplier"),
});
export type RfqSend = z.infer<typeof RfqSendSchema>;

export type RfqDirection = "outbound" | "inbound";
