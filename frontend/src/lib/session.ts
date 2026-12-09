"use client";

import { useEffect, useState } from "react";
import { config } from "./config";
import { getSupabaseBrowserClient } from "./supabase/client";

// Dashboard session state: Supabase Auth JWT + selected verified workspace businessId.
export type Session = { accessToken: string | null; businessId: string; userId?: string | null };

type StoredWorkspace = { userId: string | null; businessId: string };

const WORKSPACE_STORAGE_KEY = "kavach.workspace";
const DIAGNOSTIC_STORAGE_KEY = "kavach.session";
const SESSION_EVENT = "kavach:session";
const AUTH_EXPIRED_EVENT = "kavach:auth-expired";
const OPEN_AUTH_EVENT = "kavach:open-auth";
const MOCK_BUSINESS_ID = "b1000000-0000-4000-8000-000000000001";
const IS_DEV_DIAGNOSTIC = process.env.NODE_ENV !== "production";

function readStoredWorkspace(): StoredWorkspace | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredWorkspace>;
    if (parsed.businessId) {
      return { userId: parsed.userId ?? null, businessId: parsed.businessId };
    }
  } catch {
    // ignore malformed storage
  }
  return null;
}

function readDiagnosticSession(): { accessToken: string | null; businessId: string } | null {
  if (!IS_DEV_DIAGNOSTIC || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DIAGNOSTIC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (parsed.accessToken || parsed.businessId) {
      return {
        accessToken: parsed.accessToken ?? null,
        businessId: parsed.businessId || "",
      };
    }
  } catch {
    // ignore malformed diagnostic storage
  }
  return null;
}

export function getSelectedWorkspaceId(expectedUserId?: string | null): string | null {
  const ws = readStoredWorkspace();
  if (!ws) return null;
  if (expectedUserId && ws.userId && ws.userId !== expectedUserId) return null;
  return ws.businessId;
}

export function setSelectedWorkspaceId(userId: string | null, businessId: string | null) {
  if (typeof window === "undefined") return;
  if (!businessId) {
    window.localStorage.removeItem(WORKSPACE_STORAGE_KEY);
  } else {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ userId, businessId }));
  }
  window.dispatchEvent(new CustomEvent(SESSION_EVENT));
}

export function getSession(): Session {
  const ws = readStoredWorkspace();
  const diag = readDiagnosticSession();
  const businessId = config.allMocked
    ? ws?.businessId || config.defaultBusinessId || MOCK_BUSINESS_ID
    : ws?.businessId || diag?.businessId || "";
  return {
    accessToken: diag?.accessToken ?? null,
    businessId,
    userId: ws?.userId ?? null,
  };
}

export function setDiagnosticSession(next: { accessToken?: string | null; businessId?: string }) {
  if (!IS_DEV_DIAGNOSTIC || typeof window === "undefined") return;
  const current = readDiagnosticSession();
  const merged = {
    accessToken: next.accessToken !== undefined ? next.accessToken : current?.accessToken ?? null,
    businessId: (next.businessId ?? current?.businessId ?? "").trim(),
  };
  window.localStorage.setItem(DIAGNOSTIC_STORAGE_KEY, JSON.stringify(merged));
  if (merged.businessId) {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ userId: "diagnostic", businessId: merged.businessId }));
  }
  window.dispatchEvent(new CustomEvent(SESSION_EVENT));
}

export function clearSession() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(WORKSPACE_STORAGE_KEY);
  window.localStorage.removeItem(DIAGNOSTIC_STORAGE_KEY);
  window.dispatchEvent(new CustomEvent(SESSION_EVENT));
}

export async function getAccessToken(): Promise<string | null> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (session?.access_token) {
      const expiresAtMs = (session.expires_at ?? 0) * 1000;
      if (expiresAtMs && expiresAtMs < Date.now() + 30_000) {
        const { data: refreshed } = await supabase.auth.refreshSession();
        if (refreshed.session?.access_token) return refreshed.session.access_token;
      }
      return session.access_token;
    }
  }
  return readDiagnosticSession()?.accessToken ?? null;
}

export async function refreshAccessToken(): Promise<string | null> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.refreshSession();
  if (error || !data.session?.access_token) return null;
  window.dispatchEvent(new CustomEvent(SESSION_EVENT));
  return data.session.access_token;
}

export function notifySessionChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(SESSION_EVENT));
}

export function notifyAuthExpired() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
}

export function onAuthExpired(handler: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(AUTH_EXPIRED_EVENT, handler);
  return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handler);
}

export function openSessionDialog() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_AUTH_EVENT));
}

export function onOpenSessionDialog(handler: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(OPEN_AUTH_EVENT, handler);
  return () => window.removeEventListener(OPEN_AUTH_EVENT, handler);
}

export function useSession(): Session {
  const [session, setState] = useState<Session>(() => ({
    accessToken: null,
    businessId: config.allMocked ? config.defaultBusinessId || MOCK_BUSINESS_ID : "",
    userId: null,
  }));

  useEffect(() => {
    const sync = () => setState(getSession());
    sync();
    window.addEventListener(SESSION_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SESSION_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return session;
}
