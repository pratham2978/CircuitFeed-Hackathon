import { z } from "zod";
import { IdSchema, IsoDateSchema, paginated } from "./common";

export const ACTOR_TYPES = ["user", "agent", "api_key", "system"] as const;
export const RESOURCE_TYPES = [
  "business", "api_key", "agent", "policy", "rfq", "quotation", "negotiation", "approval", "purchase_order",
] as const;

export const AuditLogSchema = z.object({
  id: IdSchema,
  business_id: IdSchema,
  actor_type: z.string(),
  actor_id: z.string().nullish(),
  actor_name: z.string().nullish(),
  action: z.string(),
  resource_type: z.string(),
  resource_id: z.string().nullish(),
  outcome: z.string().nullish(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  created_at: IsoDateSchema,
});
export type AuditLog = z.infer<typeof AuditLogSchema>;

export const AuditLogListSchema = paginated(AuditLogSchema);

export type AuditQuery = {
  action?: string;
  resource_type?: string;
  actor_type?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
};
