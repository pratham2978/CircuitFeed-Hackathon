import { z } from "zod";

export const IdSchema = z.string().min(1);
export const IsoDateSchema = z.string().min(1);
export const CurrencySchema = z.string().default("INR");

export const ApiErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional().default({}),
  }),
});
export type ApiErrorEnvelope = z.infer<typeof ApiErrorEnvelopeSchema>;

export const paginated = <T extends z.ZodTypeAny>(item: T) =>
  z.object({ items: z.array(item), total: z.number().int().nonnegative() });

export type Paginated<T> = { items: T[]; total: number };

export const HealthSchema = z.object({ status: z.string(), version: z.string() });
export type Health = z.infer<typeof HealthSchema>;

export const PERMISSION_SCOPES = [
  "businesses:read", "businesses:write",
  "agents:read", "agents:write",
  "catalog:read", "catalog:write",
  "policies:read", "policies:write",
  "rfqs:read", "rfqs:write",
  "quotations:read", "quotations:write",
  "negotiations:write",
  "approvals:read", "approvals:decide",
  "orders:read",
  "audit:read",
  "mcp:invoke",
] as const;
export const ScopeSchema = z.enum(PERMISSION_SCOPES);
export type Scope = z.infer<typeof ScopeSchema>;
