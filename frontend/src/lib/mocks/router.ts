// MOCK ROUTER — emulates the documented /api/v1 endpoints in-memory. Only routes from
// docs/api-contract.md are implemented; anything else returns 404 like the real API would.
import type { RawResponse } from "@/lib/api/client";
import type { ApiKey, Approval, AuditLog, NegotiationRound, PolicyCheck, Quotation, Rfq } from "@/lib/schemas";
import { getSession } from "@/lib/session";
import { db, ME } from "./db";

type Body = Record<string, unknown> | undefined;
type Ctx = { params: string[]; query: URLSearchParams; body: Body; me: string };
type Handler = (ctx: Ctx) => RawResponse;

const stripBusinessId = <T extends { business_id: string }>({ business_id, ...rest }: T): Omit<T, "business_id"> => {
  void business_id;
  return rest;
};

const isMe = (id: string | null | undefined, me: string) => id === me || id === ME;

const ok = (body: unknown, status = 200): RawResponse => ({ status, body });
const fail = (status: number, code: string, message: string, details: Record<string, unknown> = {}): RawResponse => ({
  status, body: { error: { code, message, details } },
});
const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const now = () => new Date().toISOString();
const page = <T,>(items: T[], query: URLSearchParams) => {
  const limit = Number(query.get("limit") ?? 50);
  const offset = Number(query.get("offset") ?? 0);
  return { items: items.slice(offset, offset + limit), total: items.length };
};
const contains = (hay: string | null | undefined, needle: string) => (hay ?? "").toLowerCase().includes(needle.toLowerCase());
const randHex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join("");

function audit(entry: Omit<AuditLog, "id" | "business_id" | "created_at" | "metadata"> & { metadata?: Record<string, unknown> }) {
  db.audit.unshift({ id: uid(), business_id: getSession().businessId, created_at: now(), metadata: {}, ...entry });
}

const findRfq = (id: string) => db.rfqs.find((r) => r.id === id);
const findQuote = (id: string) => db.quotations.find((q) => q.id === id);
const bizName = (id: string) => db.businesses.find((b) => b.id === id)?.name ?? null;

function comparison(rfq: Rfq) {
  const qty = rfq.items.reduce((s, i) => s + i.quantity, 0);
  const rows = db.quotations
    .filter((q) => q.rfq_id === rfq.id)
    .map((q) => {
      const within = q.total_price <= rfq.budget_limit;
      const fulfils = q.available_quantity >= qty;
      const meets = new Date(q.delivery_eta) <= new Date(rfq.delivery_by);
      const priceScore = Math.max(0, 1 - q.total_price / (rfq.budget_limit * 1.5));
      const score = Math.round((priceScore * 40 + (within ? 25 : 0) + (fulfils ? 20 : 0) + (meets ? 15 : 0)) * 10) / 10;
      return {
        quotation_id: q.id, supplier_business_id: q.supplier_business_id, supplier_name: q.supplier_business_name ?? bizName(q.supplier_business_id) ?? "Supplier",
        rank: 0, total_price: q.total_price, unit_price: qty ? Math.round((q.total_price / q.available_quantity) * 100) / 100 : null,
        within_budget: within, budget_delta: rfq.budget_limit - q.total_price, available_quantity: q.available_quantity,
        fulfils_quantity: fulfils, delivery_eta: q.delivery_eta, meets_deadline: meets, score,
      };
    })
    .sort((a, b) => b.score - a.score)
    .map((r, i) => ({ ...r, rank: i + 1 }));
  const best = rows.find((r) => r.within_budget && r.fulfils_quantity && r.meets_deadline) ?? null;
  return { rfq_id: rfq.id, budget_limit: rfq.budget_limit, currency: rfq.currency, recommended_quotation_id: best?.quotation_id ?? null, rows };
}

function simulateQuotes(rfq: Rfq) {
  rfq.recipients.forEach((r, i) => {
    const agent = db.agents.find((a) => a.business_id === r.business_id && a.role !== "buyer");
    const factor = [0.92, 1.04, 0.97, 1.1][i % 4];
    const qty = rfq.items[0]?.quantity ?? 1;
    const total = Math.round(rfq.budget_limit * factor);
    const quote: Quotation = {
      id: uid(), rfq_id: rfq.id, supplier_business_id: r.business_id, supplier_business_name: r.business_name, supplier_agent_id: agent?.id ?? null,
      total_price: total, currency: rfq.currency, available_quantity: qty, delivery_eta: new Date(new Date(rfq.delivery_by).getTime() - (i + 1) * 3600_000).toISOString(),
      valid_until: new Date(Date.now() + 12 * 3600_000).toISOString(), terms: "UPI on delivery",
      items: rfq.items.map((it) => ({ name: it.name, quantity: it.quantity, unit: it.unit, unit_price: Math.round((total / qty) * 100) / 100 })),
      status: "submitted", created_at: now(),
    };
    db.quotations.push(quote);
    r.status = "quoted";
    audit({ actor_type: "agent", actor_name: agent?.name ?? r.business_name ?? "Supplier", action: "quotation.submitted", resource_type: "quotation", resource_id: quote.id, outcome: "success", metadata: { total_price: total, rfq_id: rfq.id } });
  });
  rfq.quotation_count = db.quotations.filter((q) => q.rfq_id === rfq.id).length;
  if (rfq.recipients.length) rfq.status = "quoted";
}

function negotiateRound(quote: Quotation, body: { proposed_price?: number; message: string; action: string }, actor: string): RawResponse {
  const rfq = findRfq(quote.rfq_id);
  const rounds = db.negotiations.filter((n) => n.quotation_id === quote.id);
  const buyerRounds = rounds.filter((n) => n.actor_type !== "supplier_agent").length;
  if (buyerRounds >= db.policy.max_negotiation_rounds) {
    audit({ actor_type: "system", actor_name: "Policy Engine", action: "negotiation.blocked", resource_type: "negotiation", resource_id: quote.id, outcome: "blocked", metadata: { rule: "max_negotiation_rounds", limit: db.policy.max_negotiation_rounds } });
    return fail(422, "POLICY_ROUND_LIMIT", `Negotiation limit of ${db.policy.max_negotiation_rounds} rounds reached.`, { max_negotiation_rounds: db.policy.max_negotiation_rounds });
  }
  if (body.action === "counter" && body.proposed_price != null && body.proposed_price > db.policy.max_auto_negotiation_budget && rfq && body.proposed_price > rfq.budget_limit) {
    return fail(422, "POLICY_BUDGET_EXCEEDED", "Counteroffer exceeds the RFQ budget and auto-negotiation limit.", { budget_limit: rfq.budget_limit });
  }
  const round: NegotiationRound = {
    id: uid(), quotation_id: quote.id, round_number: rounds.length + 1, actor_type: "buyer_agent", actor_name: actor,
    action: body.action, proposed_price: body.proposed_price ?? quote.total_price, message: body.message, policy_decision: "allowed", created_at: now(),
  };
  db.negotiations.push(round);
  audit({ actor_type: "agent", actor_name: actor, action: `negotiation.${body.action === "counter" ? "countered" : body.action === "accept" ? "accepted" : "rejected"}`, resource_type: "negotiation", resource_id: quote.id, outcome: "success", metadata: { proposed_price: round.proposed_price, round: round.round_number } });

  if (body.action === "counter" && body.proposed_price != null) {
    const gap = quote.total_price - body.proposed_price;
    const supplierPrice = gap <= quote.total_price * 0.06 ? body.proposed_price : Math.round(quote.total_price - gap / 2);
    const accepted = supplierPrice === body.proposed_price;
    db.negotiations.push({
      id: uid(), quotation_id: quote.id, round_number: rounds.length + 2, actor_type: "supplier_agent", actor_name: quote.supplier_business_name ?? "Supplier agent",
      action: accepted ? "accept" : "counter", proposed_price: supplierPrice,
      message: accepted ? `Agreed at ₹${supplierPrice.toLocaleString("en-IN")}.` : `Best we can do is ₹${supplierPrice.toLocaleString("en-IN")}.`,
      policy_decision: null, created_at: new Date(Date.now() + 1000).toISOString(),
    });
    quote.total_price = supplierPrice;
    quote.items = quote.items.map((it) => ({ ...it, unit_price: Math.round((supplierPrice / quote.available_quantity) * 100) / 100 }));
    quote.status = accepted ? "accepted" : "negotiating";
  } else {
    quote.status = body.action === "accept" ? "accepted" : "rejected";
  }
  if (rfq && rfq.status === "quoted") rfq.status = "negotiating";
  return ok(round, 201);
}

const routes: [string, RegExp, Handler][] = [
  ["GET", /^\/health$/, () => ok({ status: "ok", version: "0.1.0-mock" })],

  ["GET", /^\/me\/businesses$/, ({ me }) => {
    const items = db.businesses.filter((b) => b.id === me);
    return ok({ items: items.length ? items : db.businesses.slice(0, 1), total: items.length || 1 });
  }],

  ["GET", /^\/businesses$/, ({ query }) => {
    let items = [...db.businesses];
    const q = query.get("q"), cat = query.get("category"), loc = query.get("location"), cap = query.get("capability");
    if (q) items = items.filter((b) => contains(b.name, q) || contains(b.description, q) || b.capabilities.some((c) => contains(c, q)));
    if (cat) items = items.filter((b) => b.category === cat);
    if (loc) items = items.filter((b) => contains(b.location, loc));
    if (cap) items = items.filter((b) => b.capabilities.includes(cap));
    return ok(page(items, query));
  }],
  ["POST", /^\/businesses$/, ({ body }) => {
    const biz = { id: uid(), verification_status: "pending" as const, created_at: now(), ...body } as (typeof db.businesses)[number];
    db.businesses.push(biz);
    audit({ actor_type: "user", actor_name: "Operator", action: "business.registered", resource_type: "business", resource_id: biz.id, outcome: "success", metadata: { name: biz.name } });
    return ok(biz, 201);
  }],
  ["GET", /^\/businesses\/([^/]+)$/, ({ params }) => {
    const b = db.businesses.find((x) => x.id === params[0]);
    return b ? ok(b) : fail(404, "NOT_FOUND", "Business not found.");
  }],
  ["PATCH", /^\/businesses\/([^/]+)$/, ({ params, body, me }) => {
    if (params[0] !== me) return fail(403, "FORBIDDEN", "You can only update your own business profile.");
    const b = db.businesses.find((x) => x.id === me)!;
    Object.assign(b, body);
    audit({ actor_type: "user", actor_name: "Operator", action: "business.updated", resource_type: "business", resource_id: b.id, outcome: "success", metadata: { fields: Object.keys(body ?? {}) } });
    return ok(b);
  }],

  ["GET", /^\/businesses\/([^/]+)\/api-keys$/, ({ params, me }) => {
    if (params[0] !== me) return fail(403, "FORBIDDEN", "Not your business.");
    const items = db.apiKeys.filter((k) => k.business_id === me).map(stripBusinessId);
    return ok({ items, total: items.length });
  }],
  ["POST", /^\/businesses\/([^/]+)\/api-keys$/, ({ params, body, me }) => {
    if (params[0] !== me) return fail(403, "FORBIDDEN", "Not your business.");
    const prefix = `kav_live_${randHex(6)}`;
    const expiresInDays = Number(body!.expires_in_days ?? 30);
    const key = {
      id: uid(), business_id: me, name: String(body!.name), prefix, scopes: body!.scopes as ApiKey["scopes"],
      expires_at: new Date(Date.now() + expiresInDays * 86400_000).toISOString(), revoked_at: null, last_used_at: null, created_at: now(),
    };
    db.apiKeys.unshift(key);
    audit({ actor_type: "user", actor_name: "Operator", action: "api_key.created", resource_type: "api_key", resource_id: key.id, outcome: "success", metadata: { name: key.name, scopes: key.scopes } });
    return ok({ id: key.id, name: key.name, prefix, scopes: key.scopes, expires_at: key.expires_at, plaintext_key: `${prefix}_${randHex(32)}` }, 201);
  }],
  ["POST", /^\/businesses\/([^/]+)\/api-keys\/([^/]+)\/revoke$/, ({ params, me }) => {
    const key = db.apiKeys.find((k) => k.id === params[1] && k.business_id === me);
    if (!key) return fail(404, "NOT_FOUND", "API key not found.");
    key.revoked_at = now();
    audit({ actor_type: "user", actor_name: "Operator", action: "api_key.revoked", resource_type: "api_key", resource_id: key.id, outcome: "success", metadata: { prefix: key.prefix } });
    return ok(stripBusinessId(key));
  }],

  ["GET", /^\/agents$/, ({ query }) => {
    let items = [...db.agents];
    const f = (k: string) => query.get(k);
    if (f("business_id")) items = items.filter((a) => a.business_id === f("business_id"));
    if (f("role")) items = items.filter((a) => a.role === f("role"));
    if (f("status")) items = items.filter((a) => a.status === f("status"));
    if (f("category")) items = items.filter((a) => a.categories.includes(f("category")!));
    if (f("capability")) items = items.filter((a) => a.capabilities.includes(f("capability")!));
    if (f("q")) items = items.filter((a) => contains(a.name, f("q")!) || contains(a.description, f("q")!));
    return ok({ items, total: items.length });
  }],
  ["POST", /^\/agents$/, ({ body, me }) => {
    const agent = { id: uid(), business_id: me, status: "active" as const, created_at: now(), ...body } as (typeof db.agents)[number];
    db.agents.unshift(agent);
    audit({ actor_type: "user", actor_name: "Operator", action: "agent.registered", resource_type: "agent", resource_id: agent.id, outcome: "success", metadata: { name: agent.name, role: agent.role, hosting_mode: agent.hosting_mode } });
    return ok(agent, 201);
  }],
  ["GET", /^\/agents\/([^/]+)$/, ({ params }) => {
    const a = db.agents.find((x) => x.id === params[0]);
    return a ? ok(a) : fail(404, "NOT_FOUND", "Agent not found.");
  }],
  ["PATCH", /^\/agents\/([^/]+)$/, ({ params, body, me }) => {
    const a = db.agents.find((x) => x.id === params[0]);
    if (!a) return fail(404, "NOT_FOUND", "Agent not found.");
    if (a.business_id !== me) return fail(403, "FORBIDDEN", "You can only update agents owned by your business.");
    Object.assign(a, body);
    audit({ actor_type: "user", actor_name: "Operator", action: body?.status ? `agent.${body.status === "active" ? "activated" : "deactivated"}` : "agent.updated", resource_type: "agent", resource_id: a.id, outcome: "success", metadata: { name: a.name } });
    return ok(a);
  }],

  ["GET", /^\/policies$/, () => ok(db.policy)],
  ["PUT", /^\/policies$/, ({ body }) => {
    Object.assign(db.policy, body);
    audit({ actor_type: "user", actor_name: "Operator", action: "policy.updated", resource_type: "policy", resource_id: null, outcome: "success", metadata: body ?? {} });
    return ok(db.policy);
  }],

  ["GET", /^\/rfqs$/, ({ query, me }) => {
    const direction = query.get("direction") ?? "outbound";
    const items = db.rfqs
      .filter((r) => (direction === "inbound" ? r.recipients.some((x) => isMe(x.business_id, me)) : isMe(r.business_id, me)))
      .map((r) => ({ ...r, quotation_count: db.quotations.filter((q) => q.rfq_id === r.id).length }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return ok({ items, total: items.length });
  }],
  ["POST", /^\/rfqs$/, ({ body, me }) => {
    const { supplier_business_ids = [], ...rest } = body ?? {};
    const rfq = {
      id: uid(), business_id: me, status: "draft", created_at: now(), quotation_count: 0,
      recipients: (supplier_business_ids as string[]).map((id) => ({ business_id: id, business_name: bizName(id), status: "selected" })),
      ...rest,
    } as Rfq;
    db.rfqs.unshift(rfq);
    audit({ actor_type: "user", actor_name: "Operator", action: "rfq.created", resource_type: "rfq", resource_id: rfq.id, outcome: "success", metadata: { title: rfq.title, budget_limit: rfq.budget_limit } });
    return ok(rfq, 201);
  }],
  ["GET", /^\/rfqs\/([^/]+)$/, ({ params }) => {
    const r = findRfq(params[0]);
    return r ? ok(r) : fail(404, "NOT_FOUND", "RFQ not found.");
  }],
  ["POST", /^\/rfqs\/([^/]+)\/send$/, ({ params, body }) => {
    const rfq = findRfq(params[0]);
    if (!rfq) return fail(404, "NOT_FOUND", "RFQ not found.");
    if (!db.policy.allowed_categories.includes(rfq.category)) {
      audit({ actor_type: "system", actor_name: "Policy Engine", action: "policy.evaluated", resource_type: "rfq", resource_id: rfq.id, outcome: "blocked", metadata: { rule: "allowed_categories", category: rfq.category } });
      return fail(422, "POLICY_CATEGORY_NOT_ALLOWED", `Category "${rfq.category}" is not in the allowed categories policy.`);
    }
    if (rfq.budget_limit > db.policy.max_auto_rfq_budget) {
      audit({ actor_type: "system", actor_name: "Policy Engine", action: "policy.evaluated", resource_type: "rfq", resource_id: rfq.id, outcome: "blocked", metadata: { rule: "max_auto_rfq_budget", limit: db.policy.max_auto_rfq_budget, value: rfq.budget_limit } });
      return fail(422, "POLICY_BUDGET_EXCEEDED", `RFQ budget exceeds the auto-dispatch limit of ₹${db.policy.max_auto_rfq_budget.toLocaleString("en-IN")}.`);
    }
    rfq.recipients = (body!.supplier_business_ids as string[]).map((id) => ({ business_id: id, business_name: bizName(id) ?? "Verified Network Supplier", status: "pending" }));
    rfq.status = "sent";
    audit({ actor_type: "system", actor_name: "Policy Engine", action: "policy.evaluated", resource_type: "rfq", resource_id: rfq.id, outcome: "allowed", metadata: { rule: "max_auto_rfq_budget", limit: db.policy.max_auto_rfq_budget, value: rfq.budget_limit } });
    audit({ actor_type: "user", actor_name: "Operator", action: "rfq.sent", resource_type: "rfq", resource_id: rfq.id, outcome: "success", metadata: { recipients: rfq.recipients.length } });
    simulateQuotes(rfq);
    return ok(rfq);
  }],
  ["POST", /^\/rfqs\/([^/]+)\/auto-negotiate$/, ({ params }) => {
    const rfq = findRfq(params[0]);
    if (!rfq) return fail(404, "NOT_FOUND", "RFQ not found.");
    const cmp = comparison(rfq);
    const target = cmp.rows.find((r) => r.fulfils_quantity && r.meets_deadline) ?? cmp.rows[0];
    if (!target) return fail(409, "NO_QUOTATIONS", "No quotations to negotiate yet.");
    const quote = findQuote(target.quotation_id)!;
    const created: NegotiationRound[] = [];
    for (let i = 0; i < db.policy.max_negotiation_rounds && quote.status !== "accepted"; i++) {
      const offer = Math.round(Math.min(rfq.budget_limit, quote.total_price) * 0.95);
      const before = db.negotiations.length;
      const res = negotiateRound(quote, { action: "counter", proposed_price: offer, message: `Policy-bounded counter at ₹${offer.toLocaleString("en-IN")}.` }, "Buyer Scout");
      if (res.status >= 400) break;
      created.push(...db.negotiations.slice(before));
    }
    return ok({ quotation_id: quote.id, outcome: quote.status === "accepted" ? "agreed" : "in_progress", final_price: quote.total_price, rounds: created });
  }],
  ["GET", /^\/rfqs\/([^/]+)\/quotations$/, ({ params }) => {
    const items = db.quotations.filter((q) => q.rfq_id === params[0]);
    return ok({ items, total: items.length });
  }],
  ["POST", /^\/rfqs\/([^/]+)\/quotations$/, ({ params, body, me }) => {
    const rfq = findRfq(params[0]);
    if (!rfq) return fail(404, "NOT_FOUND", "RFQ not found.");
    if (!rfq.recipients.some((r) => isMe(r.business_id, me))) return fail(403, "FORBIDDEN", "Your business was not invited to this RFQ.");
    const quote: Quotation = {
      ...(body as Omit<Quotation, "id" | "rfq_id" | "supplier_business_id" | "supplier_business_name" | "status" | "created_at">),
      id: uid(), rfq_id: rfq.id, supplier_business_id: me, supplier_business_name: bizName(me) ?? "Your Business", status: "submitted", created_at: now(),
    };
    db.quotations.push(quote);
    rfq.recipients = rfq.recipients.map((r) => (isMe(r.business_id, me) ? { ...r, status: "quoted" } : r));
    audit({ actor_type: "user", actor_name: "Operator", action: "quotation.submitted", resource_type: "quotation", resource_id: quote.id, outcome: "success", metadata: { rfq_id: rfq.id, total_price: quote.total_price } });
    return ok(quote, 201);
  }],
  ["GET", /^\/rfqs\/([^/]+)\/comparison$/, ({ params }) => {
    const rfq = findRfq(params[0]);
    return rfq ? ok(comparison(rfq)) : fail(404, "NOT_FOUND", "RFQ not found.");
  }],

  ["POST", /^\/quotations\/([^/]+)\/negotiate$/, ({ params, body }) => {
    const quote = findQuote(params[0]);
    if (!quote) return fail(404, "NOT_FOUND", "Quotation not found.");
    return negotiateRound(quote, body as { proposed_price?: number; message: string; action: string }, "Operator");
  }],
  ["GET", /^\/quotations\/([^/]+)\/negotiations$/, ({ params }) => {
    const items = db.negotiations.filter((n) => n.quotation_id === params[0]).sort((a, b) => a.round_number - b.round_number);
    return ok({ items, total: items.length });
  }],
  ["POST", /^\/quotations\/([^/]+)\/request-approval$/, ({ params }) => {
    const quote = findQuote(params[0]);
    if (!quote) return fail(404, "NOT_FOUND", "Quotation not found.");
    if (db.approvals.some((a) => a.rfq_id === quote.rfq_id && a.status !== "rejected")) return fail(409, "ALREADY_PENDING", "This RFQ already has a pending or approved purchase.");
    if (quote.status === "negotiating" || quote.status === "rejected") return fail(409, "QUOTATION_NOT_AGREED", "The supplier has not agreed to this price yet. Accept or settle the negotiation first.");
    const rfq = findRfq(quote.rfq_id);
    const rounds = db.negotiations.filter((n) => n.quotation_id === quote.id && n.actor_type !== "supplier_agent").length;
    const checks: PolicyCheck[] = [
      { rule: `Within RFQ budget (₹${(rfq?.budget_limit ?? 0).toLocaleString("en-IN")})`, passed: quote.total_price <= (rfq?.budget_limit ?? Infinity), detail: rfq ? `Δ ₹${(rfq.budget_limit - quote.total_price).toLocaleString("en-IN")}` : null },
      { rule: `Max auto-negotiation budget (₹${db.policy.max_auto_negotiation_budget.toLocaleString("en-IN")})`, passed: quote.total_price <= db.policy.max_auto_negotiation_budget, detail: null },
      { rule: `Negotiation rounds ≤ ${db.policy.max_negotiation_rounds}`, passed: rounds <= db.policy.max_negotiation_rounds, detail: `${rounds} rounds used` },
      { rule: "Human PO approval required", passed: !db.policy.require_human_po_approval, detail: `Policy: require_human_po_approval = ${db.policy.require_human_po_approval}` },
    ];
    const approval: Approval = {
      id: uid(), quotation_id: quote.id, rfq_id: quote.rfq_id, rfq_title: rfq?.title ?? null, supplier_business_name: quote.supplier_business_name,
      amount: quote.total_price, currency: quote.currency, status: "pending", policy_checks: checks, requested_by: "Operator", requested_at: now(),
      decided_at: null, decided_by: null, comment: null, reason: null, purchase_order_id: null,
    };
    db.approvals.unshift(approval);
    quote.status = "pending_approval";
    if (rfq) rfq.status = "pending_approval";
    audit({ actor_type: "user", actor_name: "Operator", action: "approval.requested", resource_type: "approval", resource_id: approval.id, outcome: "pending", metadata: { amount: approval.amount, quotation_id: quote.id } });
    return ok(approval, 201);
  }],

  ["GET", /^\/approvals$/, ({ query }) => {
    const status = query.get("status");
    const items = db.approvals.filter((a) => !status || a.status === status);
    return ok({ items, total: items.length });
  }],
  ["POST", /^\/approvals\/([^/]+)\/approve$/, ({ params, body, me }) => {
    const a = db.approvals.find((x) => x.id === params[0]);
    if (!a) return fail(404, "NOT_FOUND", "Approval not found.");
    if (a.status !== "pending") return fail(409, "ALREADY_DECIDED", `Approval is already ${a.status}.`);
    const quote = findQuote(a.quotation_id);
    if (a.rfq_id && db.purchaseOrders.some((p) => p.rfq_id === a.rfq_id)) return fail(409, "RFQ_ALREADY_AWARDED", "A purchase order already exists for this RFQ.");
    const poId = uid();
    a.status = "approved"; a.decided_at = now(); a.decided_by = "Operator"; a.comment = typeof body?.comment === "string" && body.comment ? body.comment : null; a.purchase_order_id = poId;
    const logId = uid();
    db.purchaseOrders.unshift({
      id: poId, po_number: `PO-2026-${String(42 + db.purchaseOrders.length).padStart(4, "0")}`, rfq_id: a.rfq_id ?? "", quotation_id: a.quotation_id, approval_id: a.id,
      buyer_business_id: me, supplier_business_id: quote?.supplier_business_id ?? "", supplier_business_name: a.supplier_business_name, total_amount: a.amount,
      currency: a.currency, status: "issued", audit_log_id: logId, created_at: now(),
    });
    if (quote) quote.status = "accepted";
    const rfq = a.rfq_id ? findRfq(a.rfq_id) : undefined;
    if (rfq) rfq.status = "awarded";
    audit({ actor_type: "user", actor_name: "Operator", action: "approval.approved", resource_type: "approval", resource_id: a.id, outcome: "success", metadata: { comment: a.comment, amount: a.amount } });
    db.audit.unshift({ id: logId, business_id: me, actor_type: "system", actor_id: null, actor_name: "Kavach", action: "purchase_order.created", resource_type: "purchase_order", resource_id: poId, outcome: "success", metadata: { amount: a.amount, approval_id: a.id }, created_at: now() });
    return ok(a);
  }],
  ["POST", /^\/approvals\/([^/]+)\/reject$/, ({ params, body }) => {
    const a = db.approvals.find((x) => x.id === params[0]);
    if (!a) return fail(404, "NOT_FOUND", "Approval not found.");
    if (a.status !== "pending") return fail(409, "ALREADY_DECIDED", `Approval is already ${a.status}.`);
    a.status = "rejected"; a.decided_at = now(); a.decided_by = "Operator"; a.reason = typeof body?.reason === "string" ? body.reason : null;
    const quote = findQuote(a.quotation_id);
    if (quote) quote.status = "rejected";
    audit({ actor_type: "user", actor_name: "Operator", action: "approval.rejected", resource_type: "approval", resource_id: a.id, outcome: "success", metadata: { reason: a.reason } });
    return ok(a);
  }],

  ["GET", /^\/purchase-orders$/, () => ok({ items: db.purchaseOrders, total: db.purchaseOrders.length })],
  ["GET", /^\/purchase-orders\/([^/]+)$/, ({ params }) => {
    const po = db.purchaseOrders.find((p) => p.id === params[0]);
    return po ? ok(po) : fail(404, "NOT_FOUND", "Purchase order not found.");
  }],

  ["GET", /^\/audit-logs$/, ({ query }) => {
    let items = [...db.audit];
    const f = (k: string) => query.get(k);
    if (f("action")) items = items.filter((l) => contains(l.action, f("action")!));
    if (f("resource_type")) items = items.filter((l) => l.resource_type === f("resource_type"));
    if (f("actor_type")) items = items.filter((l) => l.actor_type === f("actor_type"));
    if (f("from")) items = items.filter((l) => l.created_at >= new Date(f("from")!).toISOString());
    if (f("to")) items = items.filter((l) => l.created_at <= new Date(f("to")!).toISOString());
    return ok(page(items, query));
  }],
];

export function handleMockRequest(method: string, path: string, search: string, body: Body): RawResponse {
  const ctx = { query: new URLSearchParams(search), body, me: getSession().businessId };
  for (const [m, re, handler] of routes) {
    const match = path.match(re);
    if (m === method && match) return handler({ ...ctx, params: match.slice(1) });
  }
  return fail(404, "NOT_FOUND", `No route for ${method} ${path}`);
}
