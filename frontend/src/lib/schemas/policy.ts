import { z } from "zod";

export const PolicySchema = z.object({
  max_auto_rfq_budget: z.number().nonnegative(),
  max_auto_negotiation_budget: z.number().nonnegative(),
  max_negotiation_rounds: z.number().int().min(0),
  require_human_po_approval: z.boolean(),
  require_human_payment_approval: z.boolean(),
  allowed_categories: z.array(z.string()),
});
export type Policy = z.infer<typeof PolicySchema>;

export const PolicyUpdateSchema = PolicySchema.extend({
  max_negotiation_rounds: z.number().int().min(1, "At least 1 round").max(10, "At most 10 rounds"),
});
