import { z } from "zod";

export const UnoRouterAttemptSchema = z.object({
  model: z.string(),
  status: z.string(),
  http_status: z.number().int().optional(),
  reason: z.string().optional(),
  latency_ms: z.number().optional(),
});

export const UnoRouterRoutingSchema = z.object({
  provider: z.string().default("unorouter"),
  resolved_model: z.string(),
  latency_ms: z.number().default(0),
  free_tier: z.boolean().default(true),
  estimated_cost_usd: z.number().default(0),
  usage: z
    .object({
      prompt_tokens: z.number().default(0),
      completion_tokens: z.number().default(0),
    })
    .optional(),
  attempts: z.array(UnoRouterAttemptSchema).default([]),
});
export type UnoRouterRouting = z.infer<typeof UnoRouterRoutingSchema>;

export const UnoRouterModelSchema = z.object({
  id: z.string(),
  family: z.string(),
  is_free: z.boolean(),
  allowed: z.boolean(),
  recommended: z.boolean().default(false),
  status: z.string().default("ready"),
  retry_in_seconds: z.number().default(0),
  endpoints: z.array(z.string()).default([]),
});
export type UnoRouterModel = z.infer<typeof UnoRouterModelSchema>;

export const UnoRouterModelsResponseSchema = z.object({
  items: z.array(UnoRouterModelSchema),
  total: z.number().int(),
  free_only: z.boolean(),
  default_model: z.string(),
});
export type UnoRouterModelsResponse = z.infer<typeof UnoRouterModelsResponseSchema>;

export const UnoRouterStatusSchema = z.object({
  configured: z.boolean(),
  free_only: z.boolean(),
  base_url: z.string(),
  default_model: z.string(),
  fallback_models: z.array(z.string()).default([]),
  username: z.string().nullish(),
  cooldowns: z.record(z.string(), z.unknown()).default({}),
});
export type UnoRouterStatus = z.infer<typeof UnoRouterStatusSchema>;

export const UnoRouterRouteTestResponseSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
  routing: UnoRouterRoutingSchema,
});
export type UnoRouterRouteTestResponse = z.infer<typeof UnoRouterRouteTestResponseSchema>;

export const UnoRouterDraftRfqResponseSchema = z.object({
  draft: z.object({
    title: z.string(),
    category: z.string(),
    budget_limit: z.coerce.number(),
    currency: z.string().default("INR"),
    delivery_by: z.string(),
    delivery_location: z.string(),
    items: z.array(
      z.object({
        name: z.string(),
        quantity: z.coerce.number(),
        unit: z.string(),
        notes: z.string().nullish(),
      }),
    ),
    rationale: z.string().default(""),
  }),
  routing: UnoRouterRoutingSchema,
});
export type UnoRouterDraftRfqResponse = z.infer<typeof UnoRouterDraftRfqResponseSchema>;

export const UnoRouterAnalyzeRfqResponseSchema = z.object({
  analysis: z.object({
    recommended_quotation_id: z.string().nullish(),
    summary: z.string(),
    risk_flags: z.array(z.string()).default([]),
    suggested_action: z.enum(["request_approval", "counter", "wait"]),
    suggested_counter_price: z.coerce.number().nullish(),
    suggested_message: z.string(),
  }),
  routing: UnoRouterRoutingSchema,
});
export type UnoRouterAnalyzeRfqResponse = z.infer<typeof UnoRouterAnalyzeRfqResponseSchema>;

export const UnoRouterNegotiateSuggestResponseSchema = z.object({
  suggestion: z.object({
    action: z.enum(["counter", "accept", "reject"]),
    proposed_price: z.coerce.number().nullish(),
    message: z.string(),
    reasoning: z.string().default(""),
  }),
  routing: UnoRouterRoutingSchema,
});
export type UnoRouterNegotiateSuggestResponse = z.infer<typeof UnoRouterNegotiateSuggestResponseSchema>;
