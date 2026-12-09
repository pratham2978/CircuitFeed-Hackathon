// MOCK DATA ONLY — in-memory fixtures used while backend endpoints are not implemented.
// Shapes mirror docs/api-contract.md. Never import this file from UI components.
import { config } from "@/lib/config";
import type {
  Agent, ApiKey, Approval, AuditLog, Business, NegotiationRound, Policy, PurchaseOrder, Quotation, Rfq,
} from "@/lib/schemas";

export const LEGACY_ME = "b1000000-0000-4000-8000-000000000001";
export const ME = config.defaultBusinessId || LEGACY_ME;

const H = 3600_000;
const D = 24 * H;
const at = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
const tomorrowAt = (hour: number, min = 0) => {
  const d = new Date(Date.now() + D);
  d.setHours(hour, min, 0, 0);
  return d.toISOString();
};

const bid = (n: number) => `b1000000-0000-4000-8000-00000000000${n}`;

export type MockDb = {
  businesses: Business[];
  apiKeys: (ApiKey & { business_id: string })[];
  agents: Agent[];
  policy: Policy;
  rfqs: Rfq[];
  quotations: Quotation[];
  negotiations: NegotiationRound[];
  approvals: Approval[];
  purchaseOrders: PurchaseOrder[];
  audit: AuditLog[];
};

function seed(): MockDb {
  const businesses: Business[] = [
    { id: ME, name: "Spice Route Bistro", category: "restaurant", description: "Modern South Indian kitchen serving 400 covers a day across two outlets.", location: "Bengaluru", contact_email: "ops@spiceroute.in", capabilities: ["buyer", "central_kitchen"], verification_status: "verified", created_at: at(-60 * D) },
    { id: bid(2), name: "KrishiSetu Direct", category: "produce", description: "Farmer collective supplying onions, potatoes and garlic direct from Nashik.", location: "Nashik", contact_email: "trade@krishisetu.in", capabilities: ["onions", "potatoes", "garlic", "next_day_delivery"], verification_status: "verified", created_at: at(-45 * D) },
    { id: bid(3), name: "MandiLink Fresh", category: "produce", description: "Aggregator sourcing from KR Market and Yeshwanthpur APMC.", location: "Bengaluru", contact_email: "orders@mandilink.in", capabilities: ["onions", "tomatoes", "leafy_greens", "same_day_delivery"], verification_status: "verified", created_at: at(-40 * D) },
    { id: bid(4), name: "GreenLeaf Agro Co-op", category: "produce", description: "Organic vegetable cooperative of 120 farms around Kolar.", location: "Kolar", contact_email: "hello@greenleaf.coop", capabilities: ["onions", "tomatoes", "organic"], verification_status: "pending", created_at: at(-12 * D) },
    { id: bid(5), name: "Annapurna Grains", category: "groceries", description: "Wholesale rice, pulses and flour distributor.", location: "Davangere", contact_email: "sales@annapurnagrains.in", capabilities: ["rice", "pulses", "flour"], verification_status: "verified", created_at: at(-30 * D) },
    { id: bid(6), name: "Coastal Cold Chain", category: "logistics", description: "Refrigerated last-mile logistics across Karnataka.", location: "Mangaluru", contact_email: "dispatch@coastalcold.in", capabilities: ["cold_storage", "refrigerated_transport"], verification_status: "verified", created_at: at(-25 * D) },
    { id: bid(7), name: "PackRight Supplies", category: "packaging", description: "Compostable takeaway containers and kitchen consumables.", location: "Hosur", contact_email: "b2b@packright.in", capabilities: ["containers", "compostable"], verification_status: "unverified", created_at: at(-5 * D) },
    { id: bid(8), name: "Urban Tandoor", category: "restaurant", description: "North Indian QSR chain with 6 outlets.", location: "Bengaluru", contact_email: "purchase@urbantandoor.in", capabilities: ["buyer"], verification_status: "verified", created_at: at(-20 * D) },
  ];

  const agents: Agent[] = [
    { id: "a1000000-0000-4000-8000-000000000001", business_id: ME, name: "Buyer Scout", role: "buyer", hosting_mode: "hosted", status: "active", description: "Discovers suppliers, issues RFQs and negotiates within policy.", categories: ["produce", "groceries"], capabilities: ["discover", "rfq", "negotiate"], endpoint_url: null, created_at: at(-50 * D) },
    { id: "a1000000-0000-4000-8000-000000000002", business_id: bid(2), name: "KrishiSetu Supplier Agent", role: "supplier", hosting_mode: "external_mcp", status: "active", description: "Quotes live mandi prices for Nashik produce.", categories: ["produce"], capabilities: ["quote", "negotiate"], endpoint_url: "https://agents.krishisetu.in/mcp", created_at: at(-44 * D) },
    { id: "a1000000-0000-4000-8000-000000000003", business_id: bid(3), name: "MandiLink Quote Bot", role: "supplier", hosting_mode: "hosted", status: "active", description: "Same-day produce quotations for Bengaluru.", categories: ["produce"], capabilities: ["quote"], endpoint_url: null, created_at: at(-39 * D) },
    { id: "a1000000-0000-4000-8000-000000000004", business_id: bid(5), name: "GrainMaster", role: "supplier", hosting_mode: "hosted", status: "inactive", description: "Rice and pulses quotation agent.", categories: ["groceries"], capabilities: ["quote", "negotiate"], endpoint_url: null, created_at: at(-28 * D) },
    { id: "a1000000-0000-4000-8000-000000000005", business_id: bid(8), name: "Tandoor Procurement Agent", role: "buyer", hosting_mode: "external_mcp", status: "active", description: "Custom Python agent running on Urban Tandoor infra.", categories: ["produce", "groceries"], capabilities: ["rfq", "negotiate"], endpoint_url: "https://ops.urbantandoor.in/agent", created_at: at(-15 * D) },
    { id: "a1000000-0000-4000-8000-000000000006", business_id: bid(6), name: "ColdRoute Dispatcher", role: "hybrid", hosting_mode: "hosted", status: "active", description: "Books and quotes refrigerated delivery slots.", categories: ["logistics"], capabilities: ["quote", "schedule"], endpoint_url: null, created_at: at(-22 * D) },
  ];

  const apiKeys: MockDb["apiKeys"] = [
    { id: "k1000000-0000-4000-8000-000000000001", business_id: ME, name: "Claude Desktop — Ops", prefix: "kav_live_8fd2a1", scopes: ["mcp:invoke", "businesses:read", "agents:read", "rfqs:read", "rfqs:write", "quotations:read"], expires_at: at(24 * D), revoked_at: null, last_used_at: at(-2 * H), created_at: at(-6 * D) },
    { id: "k1000000-0000-4000-8000-000000000002", business_id: ME, name: "Inventory sync script", prefix: "kav_live_3c90be", scopes: ["mcp:invoke", "rfqs:read", "orders:read"], expires_at: at(-3 * D), revoked_at: null, last_used_at: at(-4 * D), created_at: at(-33 * D) },
    { id: "k1000000-0000-4000-8000-000000000003", business_id: ME, name: "Old staging key", prefix: "kav_live_71aa04", scopes: ["mcp:invoke", "audit:read"], expires_at: at(40 * D), revoked_at: at(-9 * D), last_used_at: at(-10 * D), created_at: at(-20 * D) },
  ];

  const policy: Policy = {
    max_auto_rfq_budget: 10000,
    max_auto_negotiation_budget: 2000,
    max_negotiation_rounds: 3,
    require_human_po_approval: true,
    require_human_payment_approval: true,
    allowed_categories: ["produce", "groceries", "packaging", "logistics"],
  };

  const rfqs: Rfq[] = [
    { id: "r1000000-0000-4000-8000-000000000001", business_id: ME, title: "Onions - 50 kg", category: "produce", budget_limit: 2000, currency: "INR", delivery_by: tomorrowAt(9), delivery_location: "Bengaluru", items: [{ name: "Red Onions", quantity: 50, unit: "kg", notes: "Grade A" }], status: "quoted", recipients: [{ business_id: bid(2), business_name: "KrishiSetu Direct", status: "quoted" }, { business_id: bid(3), business_name: "MandiLink Fresh", status: "quoted" }, { business_id: bid(4), business_name: "GreenLeaf Agro Co-op", status: "quoted" }], quotation_count: 3, created_at: at(-3 * H) },
    { id: "r1000000-0000-4000-8000-000000000002", business_id: ME, title: "Basmati Rice - 25 kg", category: "groceries", budget_limit: 2500, currency: "INR", delivery_by: at(2 * D), delivery_location: "Bengaluru", items: [{ name: "Basmati Rice (1121)", quantity: 25, unit: "kg", notes: null }], status: "pending_approval", recipients: [{ business_id: bid(5), business_name: "Annapurna Grains", status: "quoted" }], quotation_count: 1, created_at: at(-20 * H) },
    { id: "r1000000-0000-4000-8000-000000000003", business_id: ME, title: "Tomatoes - 30 kg", category: "produce", budget_limit: 1500, currency: "INR", delivery_by: at(-1 * D), delivery_location: "Bengaluru", items: [{ name: "Hybrid Tomatoes", quantity: 30, unit: "kg", notes: "Firm, for gravy" }], status: "awarded", recipients: [{ business_id: bid(3), business_name: "MandiLink Fresh", status: "awarded" }], quotation_count: 1, created_at: at(-3 * D) },
    { id: "r1000000-0000-4000-8000-000000000004", business_id: ME, title: "Weekly cold-chain delivery", category: "logistics", budget_limit: 15000, currency: "INR", delivery_by: at(5 * D), delivery_location: "Bengaluru", items: [{ name: "Refrigerated van slot", quantity: 4, unit: "trips", notes: "Mon/Thu" }], status: "pending_approval", recipients: [{ business_id: bid(6), business_name: "Coastal Cold Chain", status: "quoted" }], quotation_count: 1, created_at: at(-2 * D) },
    { id: "r1000000-0000-4000-8000-000000000005", business_id: ME, title: "Takeaway containers - 500 units", category: "packaging", budget_limit: 4000, currency: "INR", delivery_by: at(4 * D), delivery_location: "Bengaluru", items: [{ name: "Compostable 750ml containers", quantity: 500, unit: "units", notes: null }], status: "draft", recipients: [], quotation_count: 0, created_at: at(-1 * H) },
    { id: "r1000000-0000-4000-8000-000000000006", business_id: bid(8), title: "Sambar masala paste - 10 kg", category: "groceries", budget_limit: 3500, currency: "INR", delivery_by: at(3 * D), delivery_location: "Bengaluru", items: [{ name: "Sambar masala paste", quantity: 10, unit: "kg", notes: "Vacuum packed" }], status: "sent", recipients: [{ business_id: ME, business_name: "Spice Route Bistro", status: "pending" }], quotation_count: 0, created_at: at(-5 * H) },
  ];

  const q = (n: number) => `q1000000-0000-4000-8000-00000000000${n}`;
  const quotations: Quotation[] = [
    { id: q(1), rfq_id: rfqs[0].id, supplier_business_id: bid(2), supplier_business_name: "KrishiSetu Direct", supplier_agent_id: agents[1].id, total_price: 2150, currency: "INR", available_quantity: 50, delivery_eta: tomorrowAt(8), valid_until: at(8 * H), terms: "Cash on delivery or UPI upon inspection", items: [{ name: "Red Onions", quantity: 50, unit: "kg", unit_price: 43 }], status: "submitted", created_at: at(-2 * H) },
    { id: q(2), rfq_id: rfqs[0].id, supplier_business_id: bid(3), supplier_business_name: "MandiLink Fresh", supplier_agent_id: agents[2].id, total_price: 1980, currency: "INR", available_quantity: 50, delivery_eta: tomorrowAt(10, 30), valid_until: at(6 * H), terms: "UPI on delivery", items: [{ name: "Red Onions", quantity: 50, unit: "kg", unit_price: 39.6 }], status: "submitted", created_at: at(-110 * 60_000) },
    { id: q(3), rfq_id: rfqs[0].id, supplier_business_id: bid(4), supplier_business_name: "GreenLeaf Agro Co-op", supplier_agent_id: null, total_price: 1640, currency: "INR", available_quantity: 40, delivery_eta: tomorrowAt(7, 30), valid_until: at(10 * H), terms: "Advance payment via UPI", items: [{ name: "Organic Red Onions", quantity: 40, unit: "kg", unit_price: 41 }], status: "submitted", created_at: at(-95 * 60_000) },
    { id: q(4), rfq_id: rfqs[1].id, supplier_business_id: bid(5), supplier_business_name: "Annapurna Grains", supplier_agent_id: agents[3].id, total_price: 2375, currency: "INR", available_quantity: 25, delivery_eta: at(36 * H), valid_until: at(1 * D), terms: "Net 7 days", items: [{ name: "Basmati Rice (1121)", quantity: 25, unit: "kg", unit_price: 95 }], status: "pending_approval", created_at: at(-18 * H) },
    { id: q(5), rfq_id: rfqs[2].id, supplier_business_id: bid(3), supplier_business_name: "MandiLink Fresh", supplier_agent_id: agents[2].id, total_price: 1260, currency: "INR", available_quantity: 30, delivery_eta: at(-1 * D - 2 * H), valid_until: at(-2 * D), terms: "UPI on delivery", items: [{ name: "Hybrid Tomatoes", quantity: 30, unit: "kg", unit_price: 42 }], status: "accepted", created_at: at(-3 * D + 2 * H) },
    { id: q(6), rfq_id: rfqs[3].id, supplier_business_id: bid(6), supplier_business_name: "Coastal Cold Chain", supplier_agent_id: agents[5].id, total_price: 12500, currency: "INR", available_quantity: 4, delivery_eta: at(5 * D), valid_until: at(2 * D), terms: "Monthly invoice", items: [{ name: "Refrigerated van slot", quantity: 4, unit: "trips", unit_price: 3125 }], status: "pending_approval", created_at: at(-40 * H) },
  ];

  const negotiations: NegotiationRound[] = [
    { id: "n1000000-0000-4000-8000-000000000001", quotation_id: q(4), round_number: 1, actor_type: "agent", actor_name: "Buyer Scout", action: "counter", proposed_price: 2250, message: "Can confirm 25 kg immediately at ₹2,250.", policy_decision: "allowed", created_at: at(-17 * H) },
    { id: "n1000000-0000-4000-8000-000000000002", quotation_id: q(4), round_number: 2, actor_type: "agent", actor_name: "GrainMaster", action: "counter", proposed_price: 2375, message: "Lowest possible for 1121 grade is ₹95/kg.", policy_decision: "allowed", created_at: at(-16.5 * H) },
    { id: "n1000000-0000-4000-8000-000000000003", quotation_id: q(4), round_number: 3, actor_type: "agent", actor_name: "Buyer Scout", action: "accept", proposed_price: 2375, message: "Accepted within ₹2,500 budget; routing for human approval.", policy_decision: "allowed", created_at: at(-16 * H) },
    { id: "n1000000-0000-4000-8000-000000000004", quotation_id: q(6), round_number: 1, actor_type: "agent", actor_name: "Buyer Scout", action: "counter", proposed_price: 11000, message: "Requesting ₹2,750 per trip for a 4-week commitment.", policy_decision: "blocked", created_at: at(-39 * H) },
    { id: "n1000000-0000-4000-8000-000000000005", quotation_id: q(5), round_number: 1, actor_type: "agent", actor_name: "Buyer Scout", action: "accept", proposed_price: 1260, message: "Accepted at ₹42/kg.", policy_decision: "allowed", created_at: at(-3 * D + 3 * H) },
  ];

  const approvals: Approval[] = [
    { id: "p1000000-0000-4000-8000-000000000001", quotation_id: q(4), rfq_id: rfqs[1].id, rfq_title: rfqs[1].title, supplier_business_name: "Annapurna Grains", amount: 2375, currency: "INR", status: "pending", policy_checks: [{ rule: "Within RFQ budget (₹2,500)", passed: true, detail: "₹125 under budget" }, { rule: "Max auto-negotiation budget (₹2,000)", passed: false, detail: "Exceeds by ₹375 — human approval required" }, { rule: "Negotiation rounds ≤ 3", passed: true, detail: "3 rounds used" }, { rule: "Category allowed (groceries)", passed: true, detail: null }, { rule: "Human PO approval required", passed: false, detail: "Policy: require_human_po_approval = true" }], requested_by: "Buyer Scout", requested_at: at(-16 * H), decided_at: null, decided_by: null, comment: null, reason: null, purchase_order_id: null },
    { id: "p1000000-0000-4000-8000-000000000002", quotation_id: q(6), rfq_id: rfqs[3].id, rfq_title: rfqs[3].title, supplier_business_name: "Coastal Cold Chain", amount: 12500, currency: "INR", status: "pending", policy_checks: [{ rule: "Within RFQ budget (₹15,000)", passed: true, detail: "₹2,500 under budget" }, { rule: "Max auto RFQ budget (₹10,000)", passed: false, detail: "Exceeds by ₹2,500" }, { rule: "Max auto-negotiation budget (₹2,000)", passed: false, detail: "Counteroffer blocked by policy" }, { rule: "Category allowed (logistics)", passed: true, detail: null }, { rule: "Human PO approval required", passed: false, detail: "Policy: require_human_po_approval = true" }], requested_by: "Buyer Scout", requested_at: at(-38 * H), decided_at: null, decided_by: null, comment: null, reason: null, purchase_order_id: null },
    { id: "p1000000-0000-4000-8000-000000000003", quotation_id: q(5), rfq_id: rfqs[2].id, rfq_title: rfqs[2].title, supplier_business_name: "MandiLink Fresh", amount: 1260, currency: "INR", status: "approved", policy_checks: [{ rule: "Within RFQ budget (₹1,500)", passed: true, detail: null }, { rule: "Human PO approval required", passed: false, detail: "Policy: require_human_po_approval = true" }], requested_by: "Buyer Scout", requested_at: at(-3 * D + 3 * H), decided_at: at(-3 * D + 4 * H), decided_by: "Ananya Rao", comment: "Approved within ₹1,500 budget", reason: null, purchase_order_id: "o1000000-0000-4000-8000-000000000001" },
  ];

  const purchaseOrders: PurchaseOrder[] = [
    { id: "o1000000-0000-4000-8000-000000000001", po_number: "PO-2026-0041", rfq_id: rfqs[2].id, quotation_id: q(5), approval_id: approvals[2].id, buyer_business_id: ME, supplier_business_id: bid(3), supplier_business_name: "MandiLink Fresh", total_amount: 1260, currency: "INR", status: "issued", audit_log_id: "l1000000-0000-4000-8000-000000000010", created_at: at(-3 * D + 4 * H) },
  ];

  const ev = (n: number, ago: number, actor_type: string, actor_name: string, action: string, resource_type: string, resource_id: string | null, outcome: string, metadata: Record<string, unknown> = {}): AuditLog => ({
    id: `l1000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`, business_id: ME, actor_type, actor_id: null, actor_name, action, resource_type, resource_id, outcome, metadata, created_at: at(-ago),
  });
  const audit: AuditLog[] = [
    ev(1, 6 * D, "user", "Ananya Rao", "api_key.created", "api_key", apiKeys[0].id, "success", { name: apiKeys[0].name, scopes: apiKeys[0].scopes }),
    ev(2, 3 * D, "agent", "Buyer Scout", "rfq.created", "rfq", rfqs[2].id, "success", { title: rfqs[2].title, budget_limit: 1500 }),
    ev(3, 3 * D - 10 * 60_000, "agent", "Buyer Scout", "rfq.sent", "rfq", rfqs[2].id, "success", { recipients: 1 }),
    ev(4, 3 * D - 2 * H, "agent", "MandiLink Quote Bot", "quotation.submitted", "quotation", q(5), "success", { total_price: 1260 }),
    ev(5, 3 * D - 3 * H, "system", "Policy Engine", "policy.evaluated", "quotation", q(5), "approval_required", { rule: "require_human_po_approval" }),
    ev(6, 3 * D - 4 * H, "user", "Ananya Rao", "approval.approved", "approval", approvals[2].id, "success", { comment: "Approved within ₹1,500 budget" }),
    ev(10, 3 * D - 4 * H, "system", "Kavach", "purchase_order.created", "purchase_order", purchaseOrders[0].id, "success", { po_number: "PO-2026-0041", total_amount: 1260 }),
    ev(11, 9 * D, "user", "Ananya Rao", "api_key.revoked", "api_key", apiKeys[2].id, "success", { prefix: apiKeys[2].prefix }),
    ev(12, 40 * H, "agent", "ColdRoute Dispatcher", "quotation.submitted", "quotation", q(6), "success", { total_price: 12500 }),
    ev(13, 39 * H, "agent", "Buyer Scout", "negotiation.countered", "negotiation", q(6), "blocked", { proposed_price: 11000, rule: "max_auto_negotiation_budget", limit: 2000 }),
    ev(14, 38 * H, "agent", "Buyer Scout", "approval.requested", "approval", approvals[1].id, "pending", { amount: 12500 }),
    ev(15, 18 * H, "api_key", "kav_live_8fd2a1", "mcp.tool_invoked", "rfq", rfqs[1].id, "success", { tool: "list_rfqs", client: "Claude Desktop" }),
    ev(16, 17 * H, "agent", "Buyer Scout", "negotiation.countered", "negotiation", q(4), "success", { proposed_price: 2250, round: 1 }),
    ev(17, 16 * H, "agent", "Buyer Scout", "approval.requested", "approval", approvals[0].id, "pending", { amount: 2375 }),
    ev(18, 5 * H, "agent", "Tandoor Procurement Agent", "rfq.received", "rfq", rfqs[5].id, "success", { from: "Urban Tandoor" }),
    ev(19, 3 * H, "agent", "Buyer Scout", "rfq.created", "rfq", rfqs[0].id, "success", { title: "Onions - 50 kg", budget_limit: 2000 }),
    ev(20, 3 * H - 5 * 60_000, "system", "Policy Engine", "policy.evaluated", "rfq", rfqs[0].id, "allowed", { rule: "max_auto_rfq_budget", limit: 10000, value: 2000 }),
    ev(21, 3 * H - 6 * 60_000, "agent", "Buyer Scout", "rfq.sent", "rfq", rfqs[0].id, "success", { recipients: 3 }),
    ev(22, 2 * H, "agent", "KrishiSetu Supplier Agent", "quotation.submitted", "quotation", q(1), "success", { total_price: 2150 }),
    ev(23, 110 * 60_000, "agent", "MandiLink Quote Bot", "quotation.submitted", "quotation", q(2), "success", { total_price: 1980 }),
    ev(24, 95 * 60_000, "user", "GreenLeaf Agro Co-op", "quotation.submitted", "quotation", q(3), "success", { total_price: 1640, available_quantity: 40 }),
    ev(25, 2 * H, "api_key", "kav_live_3c90be", "auth.rejected", "api_key", apiKeys[1].id, "denied", { reason: "API key expired" }),
    ev(26, 1 * H, "user", "Ananya Rao", "rfq.created", "rfq", rfqs[4].id, "success", { title: rfqs[4].title }),
  ];
  audit.sort((a, b) => b.created_at.localeCompare(a.created_at));

  return { businesses, apiKeys, agents, policy, rfqs, quotations, negotiations, approvals, purchaseOrders, audit };
}

export const db: MockDb = seed();
