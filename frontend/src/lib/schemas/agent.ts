import { z } from "zod";
import { IdSchema, IsoDateSchema, paginated } from "./common";

export const AgentRoleSchema = z.enum(["buyer", "supplier", "hybrid"]);
export const HostingModeSchema = z.enum(["hosted", "external_mcp"]);
export const AgentStatusSchema = z.enum(["active", "inactive"]);

export const AgentSchema = z.object({
  id: IdSchema,
  business_id: IdSchema,
  name: z.string(),
  role: AgentRoleSchema,
  hosting_mode: HostingModeSchema,
  status: AgentStatusSchema,
  description: z.string().nullish(),
  categories: z.array(z.string()).default([]),
  capabilities: z.array(z.string()).default([]),
  endpoint_url: z.string().nullish(),
  created_at: IsoDateSchema,
});
export type Agent = z.infer<typeof AgentSchema>;
export type AgentRole = z.infer<typeof AgentRoleSchema>;

export const AgentListSchema = paginated(AgentSchema);

export const AgentCreateSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
    role: AgentRoleSchema,
    hosting_mode: HostingModeSchema,
    description: z.string().trim().max(500).default(""),
    categories: z.array(z.string().trim().min(1)).min(1, "Add at least one category"),
    capabilities: z.array(z.string().trim().min(1)).default([]),
    endpoint_url: z.string().trim().url("Enter a valid URL").nullable(),
  })
  .refine((v) => v.hosting_mode !== "external_mcp" || !!v.endpoint_url, {
    message: "External MCP agents need an endpoint URL",
    path: ["endpoint_url"],
  });
export type AgentCreate = z.infer<typeof AgentCreateSchema>;

export const AgentUpdateSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  categories: z.array(z.string()).optional(),
  capabilities: z.array(z.string()).optional(),
  endpoint_url: z.string().nullable().optional(),
  status: AgentStatusSchema.optional(),
});
export type AgentUpdate = z.infer<typeof AgentUpdateSchema>;

export type AgentQuery = {
  business_id?: string;
  role?: string;
  category?: string;
  capability?: string;
  status?: string;
  q?: string;
};

export const AgentConfigurationInputSchema = z.object({
  provider: z.enum(["unorouter", "gemini", "groq"]),
  model: z.string().trim().min(1, "Model name is required").max(100),
  instructions: z.string().trim().min(1, "Instructions are required").max(12000),
  max_cost_usd: z.number().positive().max(10).default(0.25),
  timeout_seconds: z.number().int().min(1).max(120).default(30),
  max_attempts: z.number().int().min(1).max(10).default(3),
});
export type AgentConfigurationInput = z.infer<typeof AgentConfigurationInputSchema>;

export const AgentConfigurationSchema = z.object({
  id: IdSchema,
  agent_id: IdSchema,
  business_id: IdSchema,
  version: z.number().int(),
  provider: z.string(),
  model: z.string(),
  instructions: z.string(),
  max_cost_usd: z.coerce.number().nullish(),
  timeout_seconds: z.number().int(),
  max_attempts: z.number().int(),
  created_at: IsoDateSchema,
});
export type AgentConfiguration = z.infer<typeof AgentConfigurationSchema>;

export const AgentConfigurationListSchema = z.object({
  items: z.array(AgentConfigurationSchema),
});

export const AgentRunInputSchema = z.object({
  prompt: z.string().trim().min(1, "Prompt is required").max(10000),
  rfq_id: IdSchema.nullable().optional(),
});
export type AgentRunInput = z.infer<typeof AgentRunInputSchema>;

export const AgentRunStepSchema = z.object({
  sequence: z.number().int(),
  kind: z.string(),
  status: z.string(),
  input: z.unknown().nullish(),
  output: z.unknown().nullish(),
  error_code: z.string().nullish(),
  created_at: IsoDateSchema,
});

export const AgentRunEventSchema = z.object({
  id: z.union([z.number(), z.string()]),
  event_type: z.string(),
  detail: z.record(z.string(), z.unknown()).nullish(),
  created_at: IsoDateSchema,
});

export const AgentRunSchema = z.object({
  id: IdSchema,
  business_id: IdSchema,
  agent_id: IdSchema,
  configuration_id: IdSchema.nullish(),
  status: z.string(),
  attempt: z.number().int().optional(),
  cancel_requested: z.boolean().optional(),
  error_code: z.string().nullish(),
  result: z.record(z.string(), z.unknown()).nullish(),
  created_at: IsoDateSchema,
  finished_at: IsoDateSchema.nullish(),
  steps: z.array(AgentRunStepSchema).optional(),
  events: z.array(AgentRunEventSchema).optional(),
});
export type AgentRun = z.infer<typeof AgentRunSchema>;
