import { z } from "zod";
import { CurrencySchema, IdSchema, IsoDateSchema, paginated } from "./common";

export const QuotationItemSchema = z.object({
  name: z.string(),
  quantity: z.number(),
  unit: z.string(),
  unit_price: z.number(),
});

export const QuotationSchema = z.object({
  id: IdSchema,
  rfq_id: IdSchema,
  supplier_business_id: IdSchema,
  supplier_business_name: z.string().nullish(),
  supplier_agent_id: IdSchema.nullish(),
  total_price: z.number(),
  currency: CurrencySchema,
  available_quantity: z.number(),
  delivery_eta: IsoDateSchema,
  valid_until: IsoDateSchema,
  terms: z.string().nullish(),
  items: z.array(QuotationItemSchema).default([]),
  status: z.string().default("submitted"),
  created_at: IsoDateSchema.optional(),
});
export type Quotation = z.infer<typeof QuotationSchema>;

export const QuotationListSchema = paginated(QuotationSchema);

// Comparison row shape is an assumption pending backend confirmation (contract §2.7 lists ranking criteria only).
export const ComparisonRowSchema = z.object({
  quotation_id: IdSchema,
  supplier_business_id: IdSchema,
  supplier_name: z.string(),
  rank: z.number().int(),
  total_price: z.number(),
  unit_price: z.number().nullish(),
  within_budget: z.boolean(),
  budget_delta: z.number(),
  available_quantity: z.number(),
  fulfils_quantity: z.boolean(),
  delivery_eta: IsoDateSchema,
  meets_deadline: z.boolean(),
  score: z.number().nullish(),
});
export type ComparisonRow = z.infer<typeof ComparisonRowSchema>;

export const ComparisonSchema = z.object({
  rfq_id: IdSchema,
  budget_limit: z.number(),
  currency: CurrencySchema,
  recommended_quotation_id: IdSchema.nullable(),
  rows: z.array(ComparisonRowSchema),
});
export type Comparison = z.infer<typeof ComparisonSchema>;

export const NegotiationActionSchema = z.enum(["counter", "accept", "reject"]);

export const NegotiateSchema = z
  .object({
    proposed_price: z.number().positive("Price must be greater than 0").optional(),
    message: z.string().trim().min(1, "Message is required").max(500),
    action: NegotiationActionSchema,
  })
  .refine((v) => v.action !== "counter" || v.proposed_price != null, {
    message: "A counteroffer needs a proposed price",
    path: ["proposed_price"],
  });
export type NegotiateInput = z.infer<typeof NegotiateSchema>;

export const NegotiationRoundSchema = z.object({
  id: IdSchema,
  quotation_id: IdSchema,
  round_number: z.number().int(),
  actor_type: z.string(),
  actor_name: z.string().nullish(),
  action: z.string(),
  proposed_price: z.number().nullish(),
  message: z.string().nullish(),
  policy_decision: z.string().nullish(),
  created_at: IsoDateSchema,
});
export type NegotiationRound = z.infer<typeof NegotiationRoundSchema>;

export const NegotiationListSchema = paginated(NegotiationRoundSchema);
