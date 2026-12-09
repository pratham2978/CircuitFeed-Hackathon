import type { z } from "zod";
import { config, isMocked } from "@/lib/config";
import { getAccessToken, getSession, notifyAuthExpired, refreshAccessToken } from "@/lib/session";
import { ApiErrorEnvelopeSchema } from "@/lib/schemas/common";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type RequestOptions<S extends z.ZodTypeAny> = {
  method?: Method;
  query?: Query;
  body?: unknown;
  schema: S;
  signal?: AbortSignal;
  omitBusinessHeader?: boolean;
  idempotencyKey?: string;
};

export type RawResponse = { status: number; body: unknown };

function toSearch(query?: Query) {
  const params = new URLSearchParams();
  Object.entries(query ?? {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  });
  const s = params.toString();
  return s ? `?${s}` : "";
}

async function performFetch(
  method: Method,
  path: string,
  query: Query | undefined,
  body: unknown,
  token: string | null,
  businessId: string,
  omitBusinessHeader: boolean | undefined,
  idempotencyKey: string | undefined,
  signal?: AbortSignal,
): Promise<RawResponse> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (!omitBusinessHeader && businessId) headers["X-Business-Id"] = businessId;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${config.apiBaseUrl}${path}${toSearch(query)}`, {
      method,
      headers,
      signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw new ApiError(0, "NETWORK_ERROR", `Could not reach the Kavach API (${(e as Error).message})`);
  }
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function liveFetch(
  method: Method,
  path: string,
  query: Query | undefined,
  body: unknown,
  omitBusinessHeader: boolean | undefined,
  explicitIdempotencyKey: string | undefined,
  signal?: AbortSignal,
): Promise<RawResponse> {
  const session = getSession();
  const token = await getAccessToken();
  const mutating = method === "POST" || method === "PUT" || method === "PATCH";
  const key =
    explicitIdempotencyKey ??
    (mutating && typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : undefined);

  const res = await performFetch(method, path, query, body, token, session.businessId, omitBusinessHeader, key, signal);

  if (res.status === 401 && token) {
    const refreshed = await refreshAccessToken();
    if (refreshed && refreshed !== token) {
      const retry = await performFetch(method, path, query, body, refreshed, session.businessId, omitBusinessHeader, key, signal);
      if (retry.status === 401) notifyAuthExpired();
      return retry;
    }
    notifyAuthExpired();
  }

  return res;
}

async function mockFetch(method: Method, path: string, query: Query | undefined, body: unknown): Promise<RawResponse> {
  const { handleMockRequest } = await import("@/lib/mocks/router");
  await new Promise((r) => setTimeout(r, 180 + Math.random() * 220));
  return handleMockRequest(method, path, toSearch(query), body === undefined ? undefined : JSON.parse(JSON.stringify(body)));
}

export async function apiRequest<S extends z.ZodTypeAny>(path: string, opts: RequestOptions<S>): Promise<z.output<S>> {
  const method = opts.method ?? "GET";
  const raw = isMocked(path)
    ? await mockFetch(method, path, opts.query, opts.body)
    : await liveFetch(method, path, opts.query, opts.body, opts.omitBusinessHeader, opts.idempotencyKey, opts.signal);

  if (raw.status >= 400) {
    const env = ApiErrorEnvelopeSchema.safeParse(raw.body);
    if (env.success) throw new ApiError(raw.status, env.data.error.code, env.data.error.message, env.data.error.details);
    throw new ApiError(raw.status, "HTTP_ERROR", `Request failed with status ${raw.status}`);
  }

  const parsed = opts.schema.safeParse(raw.body);
  if (!parsed.success) {
    console.error(`[kavach-api] ${method} ${path} response failed validation`, parsed.error.issues);
    throw new ApiError(raw.status, "INVALID_RESPONSE", "The server response did not match the API contract.", {
      issues: parsed.error.issues,
    });
  }
  return parsed.data;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Something went wrong.";
}
