import { z } from "zod";
import { IdSchema, IsoDateSchema, ScopeSchema, paginated } from "./common";

export const ApiKeySchema = z.object({
  id: IdSchema,
  name: z.string(),
  prefix: z.string(),
  scopes: z.array(z.string()),
  expires_at: IsoDateSchema.nullable(),
  revoked_at: IsoDateSchema.nullable().default(null),
  last_used_at: IsoDateSchema.nullable().default(null),
  created_at: IsoDateSchema.optional(),
});
export type ApiKey = z.infer<typeof ApiKeySchema>;

export const ApiKeyListSchema = z.union([paginated(ApiKeySchema), z.array(ApiKeySchema)]).transform(
  (v) => (Array.isArray(v) ? { items: v, total: v.length } : v),
);

export const ApiKeyCreatedSchema = z.object({
  id: IdSchema,
  name: z.string(),
  prefix: z.string(),
  scopes: z.array(z.string()),
  expires_at: IsoDateSchema.nullable(),
  plaintext_key: z.string(),
});
export type ApiKeyCreated = z.infer<typeof ApiKeyCreatedSchema>;

export const ApiKeyCreateSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  scopes: z.array(ScopeSchema).min(1, "Select at least one scope"),
  expires_in_days: z.number().int().min(1).max(365),
});
export type ApiKeyCreate = z.infer<typeof ApiKeyCreateSchema>;

export type ApiKeyState = "active" | "expired" | "revoked";
export function apiKeyState(key: ApiKey): ApiKeyState {
  if (key.revoked_at) return "revoked";
  if (key.expires_at && new Date(key.expires_at).getTime() < Date.now()) return "expired";
  return "active";
}
