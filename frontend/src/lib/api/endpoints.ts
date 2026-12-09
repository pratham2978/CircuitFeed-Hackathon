import { z } from "zod";
import { apiRequest } from "./client";
import {
  AgentConfigurationInputSchema, AgentConfigurationListSchema, AgentConfigurationSchema,
  AgentCreateSchema, AgentListSchema, AgentRunInputSchema, AgentRunSchema, AgentSchema,
  ApiKeyCreateSchema, ApiKeyCreatedSchema, ApiKeyListSchema, ApiKeySchema,
  ApprovalListSchema, ApprovalSchema, ApproveSchema, AuditLogListSchema, BusinessCreateSchema, BusinessListSchema,
  BusinessSchema, BusinessUpdateSchema, ComparisonSchema, HealthSchema, MyBusinessListSchema, NegotiateSchema, NegotiationListSchema,
  NegotiationRoundSchema, PolicySchema, PolicyUpdateSchema, PurchaseOrderListSchema, PurchaseOrderSchema, QuotationListSchema,
  QuotationSchema, RejectSchema, RfqCreateSchema, RfqListSchema, RfqSchema, RfqSendSchema,
  UnoRouterAnalyzeRfqResponseSchema, UnoRouterDraftRfqResponseSchema, UnoRouterModelsResponseSchema,
  UnoRouterNegotiateSuggestResponseSchema, UnoRouterRouteTestResponseSchema, UnoRouterStatusSchema,
  type AgentConfigurationInput, type AgentCreate, type AgentQuery, type AgentRunInput, type AgentUpdate,
  type ApiKeyCreate, type ApprovalStatus, type AuditQuery, type BusinessCreate, type BusinessQuery,
  type BusinessUpdate, type NegotiateInput, type Policy, type RfqCreate, type RfqDirection,
} from "@/lib/schemas";

// Request bodies are validated with Zod before leaving the browser; responses are validated in apiRequest.
const enc = <S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> => schema.parse(input);
const Any = z.unknown();

export const QuotationSubmitSchema = z.object({
  supplier_agent_id: z.string().nullable().default(null),
  total_price: z.number().positive("Total price must be greater than 0"),
  currency: z.string().default("INR"),
  available_quantity: z.number().positive("Available quantity must be positive"),
  delivery_eta: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Enter a valid date"),
  valid_until: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Enter a valid date"),
  terms: z.string().trim().max(500).default(""),
  items: z.array(z.object({ name: z.string(), quantity: z.number(), unit: z.string(), unit_price: z.number().positive() })).min(1),
});
export type QuotationSubmit = z.infer<typeof QuotationSubmitSchema>;

export const AutoNegotiateResultSchema = z.object({
  quotation_id: z.string(),
  outcome: z.string(),
  final_price: z.number().nullish(),
  rounds: z.array(NegotiationRoundSchema).default([]),
});

export const healthApi = {
  get: () => apiRequest("/health", { schema: HealthSchema, omitBusinessHeader: true }),
};

export const meApi = {
  businesses: () => apiRequest("/me/businesses", { schema: MyBusinessListSchema, omitBusinessHeader: true }),
};

export const businessesApi = {
  list: (query: BusinessQuery = {}) => apiRequest("/businesses", { query, schema: BusinessListSchema }),
  get: (id: string) => apiRequest(`/businesses/${id}`, { schema: BusinessSchema }),
  create: (input: BusinessCreate) =>
    apiRequest("/businesses", { method: "POST", body: enc(BusinessCreateSchema, input), schema: BusinessSchema, omitBusinessHeader: true }),
  update: (id: string, input: BusinessUpdate) =>
    apiRequest(`/businesses/${id}`, { method: "PATCH", body: enc(BusinessUpdateSchema, input), schema: BusinessSchema }),
};

export const apiKeysApi = {
  list: (businessId: string) => apiRequest(`/businesses/${businessId}/api-keys`, { schema: ApiKeyListSchema }),
  create: (businessId: string, input: ApiKeyCreate) =>
    apiRequest(`/businesses/${businessId}/api-keys`, { method: "POST", body: enc(ApiKeyCreateSchema, input), schema: ApiKeyCreatedSchema }),
  revoke: (businessId: string, keyId: string) =>
    apiRequest(`/businesses/${businessId}/api-keys/${keyId}/revoke`, { method: "POST", schema: ApiKeySchema.or(Any) }),
};

export const agentsApi = {
  list: (query: AgentQuery = {}) => apiRequest("/agents", { query, schema: AgentListSchema }),
  get: (id: string) => apiRequest(`/agents/${id}`, { schema: AgentSchema }),
  create: (input: AgentCreate) => apiRequest("/agents", { method: "POST", body: enc(AgentCreateSchema, input), schema: AgentSchema }),
  update: (id: string, input: AgentUpdate) => apiRequest(`/agents/${id}`, { method: "PATCH", body: input, schema: AgentSchema }),
  configurations: (id: string) => apiRequest(`/agents/${id}/configurations`, { schema: AgentConfigurationListSchema }),
  configure: (id: string, input: AgentConfigurationInput) =>
    apiRequest(`/agents/${id}/configurations`, { method: "POST", body: enc(AgentConfigurationInputSchema, input), schema: AgentConfigurationSchema }),
  run: (id: string, input: AgentRunInput) =>
    apiRequest(`/agents/${id}/runs`, { method: "POST", body: enc(AgentRunInputSchema, input), schema: AgentRunSchema }),
  getRun: (runId: string) => apiRequest(`/agents/runs/${runId}`, { schema: AgentRunSchema }),
  cancelRun: (runId: string) => apiRequest(`/agents/runs/${runId}/cancel`, { method: "POST", schema: AgentRunSchema }),
};

export const policiesApi = {
  get: () => apiRequest("/policies", { schema: PolicySchema }),
  update: (input: Policy) => apiRequest("/policies", { method: "PUT", body: enc(PolicyUpdateSchema, input), schema: PolicySchema }),
};

export const rfqsApi = {
  list: (direction: RfqDirection = "outbound") => apiRequest("/rfqs", { query: { direction }, schema: RfqListSchema }),
  get: (id: string) => apiRequest(`/rfqs/${id}`, { schema: RfqSchema }),
  create: (input: RfqCreate) => apiRequest("/rfqs", { method: "POST", body: enc(RfqCreateSchema, input), schema: RfqSchema }),
  send: (id: string, supplierIds: string[]) =>
    apiRequest(`/rfqs/${id}/send`, { method: "POST", body: enc(RfqSendSchema, { supplier_business_ids: supplierIds }), schema: RfqSchema }),
  autoNegotiate: (id: string) => apiRequest(`/rfqs/${id}/auto-negotiate`, { method: "POST", schema: AutoNegotiateResultSchema }),
};

export const quotationsApi = {
  listForRfq: (rfqId: string) => apiRequest(`/rfqs/${rfqId}/quotations`, { schema: QuotationListSchema }),
  submit: (rfqId: string, input: QuotationSubmit) =>
    apiRequest(`/rfqs/${rfqId}/quotations`, { method: "POST", body: enc(QuotationSubmitSchema, input), schema: QuotationSchema }),
  comparison: (rfqId: string) => apiRequest(`/rfqs/${rfqId}/comparison`, { schema: ComparisonSchema }),
  negotiate: (quotationId: string, input: NegotiateInput) =>
    apiRequest(`/quotations/${quotationId}/negotiate`, { method: "POST", body: enc(NegotiateSchema, input), schema: NegotiationRoundSchema }),
  negotiations: (quotationId: string) => apiRequest(`/quotations/${quotationId}/negotiations`, { schema: NegotiationListSchema }),
  requestApproval: (quotationId: string) =>
    apiRequest(`/quotations/${quotationId}/request-approval`, { method: "POST", schema: ApprovalSchema }),
};

export const approvalsApi = {
  list: (status?: ApprovalStatus) => apiRequest("/approvals", { query: { status }, schema: ApprovalListSchema }),
  approve: (id: string, comment: string) =>
    apiRequest(`/approvals/${id}/approve`, { method: "POST", body: enc(ApproveSchema, { comment }), schema: ApprovalSchema }),
  reject: (id: string, reason: string) =>
    apiRequest(`/approvals/${id}/reject`, { method: "POST", body: enc(RejectSchema, { reason }), schema: ApprovalSchema }),
};

export const purchaseOrdersApi = {
  list: () => apiRequest("/purchase-orders", { schema: PurchaseOrderListSchema }),
  get: (id: string) => apiRequest(`/purchase-orders/${id}`, { schema: PurchaseOrderSchema }),
};

export const auditApi = {
  list: (query: AuditQuery = {}) => apiRequest("/audit-logs", { query, schema: AuditLogListSchema }),
};

export const unorouterApi = {
  status: () => apiRequest("/unorouter/status", { schema: UnoRouterStatusSchema, omitBusinessHeader: true }),
  models: () => apiRequest("/unorouter/models", { schema: UnoRouterModelsResponseSchema, omitBusinessHeader: true }),
  routeTest: (input: { model?: string; prompt?: string; auto_fallback?: boolean } = {}) =>
    apiRequest("/unorouter/route-test", { method: "POST", body: input, schema: UnoRouterRouteTestResponseSchema, omitBusinessHeader: true }),
  draftRfq: (input: { prompt: string; model?: string; auto_fallback?: boolean }) =>
    apiRequest("/unorouter/draft-rfq", { method: "POST", body: input, schema: UnoRouterDraftRfqResponseSchema }),
  analyzeRfq: (rfqId: string, input: { model?: string; auto_fallback?: boolean } = {}) =>
    apiRequest(`/unorouter/analyze-rfq/${rfqId}`, { method: "POST", body: input, schema: UnoRouterAnalyzeRfqResponseSchema }),
  negotiateSuggest: (quotationId: string, input: { model?: string; auto_fallback?: boolean } = {}) =>
    apiRequest(`/unorouter/negotiate-suggest/${quotationId}`, { method: "POST", body: input, schema: UnoRouterNegotiateSuggestResponseSchema }),
};
