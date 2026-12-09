"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { businessesApi, errorMessage, meApi } from "@/lib/api";
import { config } from "@/lib/config";
import type { BusinessCreate, MyBusiness } from "@/lib/schemas";
import {
  clearSession,
  getSelectedWorkspaceId,
  getSession,
  notifySessionChanged,
  onAuthExpired,
  setSelectedWorkspaceId,
} from "@/lib/session";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export type AuthUser = { id: string; email: string | null };
export type AuthStatus = "loading" | "unauthenticated" | "authenticated" | "recovery";
export type WorkspaceStatus = "idle" | "loading" | "onboarding" | "selecting" | "ready" | "error";

type AuthContextValue = {
  authStatus: AuthStatus;
  user: AuthUser | null;
  businesses: MyBusiness[];
  activeBusiness: MyBusiness | null;
  workspaceStatus: WorkspaceStatus;
  workspaceError: string | null;
  selectBusiness: (businessId: string) => void;
  openWorkspaceSelector: () => void;
  openOnboarding: () => void;
  registerBusiness: (input: BusinessCreate) => Promise<void>;
  reloadBusinesses: () => Promise<void>;
  completeRecovery: () => Promise<void>;
  signOut: () => Promise<void>;
  updateDiagnosticAuth: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [authStatus, setAuthStatus] = useState<AuthStatus>(config.allMocked ? "authenticated" : "loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [businesses, setBusinesses] = useState<MyBusiness[]>([]);
  const [activeBusiness, setActiveBusiness] = useState<MyBusiness | null>(null);
  const [workspaceStatus, setWorkspaceStatus] = useState<WorkspaceStatus>("idle");
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const loadSeq = useRef(0);

  const loadWorkspaces = useCallback(async (uid: string, preferredId?: string | null) => {
    const seq = ++loadSeq.current;
    setWorkspaceStatus("loading");
    setWorkspaceError(null);

    try {
      const res = await meApi.businesses();
      if (seq !== loadSeq.current) return;

      const items = res.items;
      setBusinesses(items);

      if (items.length === 0) {
        setActiveBusiness(null);
        setSelectedWorkspaceId(uid, null);
        setWorkspaceStatus("onboarding");
        return;
      }

      if (items.length === 1) {
        const only = items[0];
        setActiveBusiness(only);
        setSelectedWorkspaceId(uid, only.id);
        setWorkspaceStatus("ready");
        return;
      }

      const candidateId = preferredId ?? getSelectedWorkspaceId(uid);
      const matched = candidateId ? items.find((b) => b.id === candidateId) ?? null : null;
      if (matched) {
        setActiveBusiness(matched);
        setSelectedWorkspaceId(uid, matched.id);
        setWorkspaceStatus("ready");
      } else {
        setActiveBusiness(null);
        setSelectedWorkspaceId(uid, null);
        setWorkspaceStatus("selecting");
      }
    } catch (e) {
      if (seq !== loadSeq.current) return;
      setBusinesses([]);
      setActiveBusiness(null);
      setWorkspaceError(errorMessage(e));
      setWorkspaceStatus("error");
    }
  }, []);

  const syncDiagnosticOrMock = useCallback(async () => {
    if (config.allMocked) {
      setUser({ id: "mock-user", email: "demo@kavach.local" });
      setAuthStatus("authenticated");
      await loadWorkspaces("mock-user");
      return true;
    }
    const diag = getSession();
    if (process.env.NODE_ENV !== "production" && diag.accessToken) {
      setUser({ id: "diagnostic", email: null });
      setAuthStatus("authenticated");
      await loadWorkspaces("diagnostic", diag.businessId || null);
      return true;
    }
    return false;
  }, [loadWorkspaces]);

  useEffect(() => {
    let active = true;
    const supabase = getSupabaseBrowserClient();

    const init = async () => {
      if (config.allMocked) {
        await syncDiagnosticOrMock();
        return;
      }

      if (!supabase) {
        if (!(await syncDiagnosticOrMock())) {
          setAuthStatus("unauthenticated");
        }
        return;
      }

      const { data } = await supabase.auth.getSession();
      if (!active) return;

      if (data.session?.user) {
        const authUser = { id: data.session.user.id, email: data.session.user.email ?? null };
        setUser(authUser);
        setAuthStatus(pathname === "/reset-password" ? "recovery" : "authenticated");
        notifySessionChanged();
        if (pathname !== "/reset-password") {
          await loadWorkspaces(authUser.id);
        }
      } else if (!(await syncDiagnosticOrMock())) {
        setUser(null);
        setBusinesses([]);
        setActiveBusiness(null);
        setWorkspaceStatus("idle");
        setAuthStatus("unauthenticated");
      }
    };

    void init();

    if (!supabase) {
      return () => {
        active = false;
      };
    }

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY") {
        if (session?.user) setUser({ id: session.user.id, email: session.user.email ?? null });
        setAuthStatus("recovery");
        return;
      }
      if (event === "SIGNED_OUT" || !session?.user) {
        if (process.env.NODE_ENV !== "production" && getSession().accessToken) {
          return;
        }
        loadSeq.current++;
        clearSession();
        setUser(null);
        setBusinesses([]);
        setActiveBusiness(null);
        setWorkspaceStatus("idle");
        setWorkspaceError(null);
        setAuthStatus("unauthenticated");
        return;
      }
      if (event === "SIGNED_IN" || event === "USER_UPDATED" || event === "TOKEN_REFRESHED") {
        const nextUser = { id: session.user.id, email: session.user.email ?? null };
        setUser(nextUser);
        notifySessionChanged();
        if (event === "SIGNED_IN") {
          setAuthStatus(pathname === "/reset-password" ? "recovery" : "authenticated");
          if (pathname !== "/reset-password") {
            void loadWorkspaces(nextUser.id);
          }
        }
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadWorkspaces, pathname, syncDiagnosticOrMock]);

  const signOut = useCallback(async () => {
    loadSeq.current++;
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => null);
    }
    clearSession();
    setUser(null);
    setBusinesses([]);
    setActiveBusiness(null);
    setWorkspaceStatus("idle");
    setWorkspaceError(null);
    setAuthStatus("unauthenticated");
    if (pathname !== "/") router.push("/");
  }, [pathname, router]);

  useEffect(() => {
    return onAuthExpired(() => {
      toast.error("Your session expired", { description: "Please sign in again to continue." });
      void signOut();
    });
  }, [signOut]);

  const selectBusiness = useCallback(
    (businessId: string) => {
      const target = businesses.find((b) => b.id === businessId);
      if (!target || !user) {
        toast.error("Workspace unavailable", { description: "You can only open businesses associated with your account." });
        return;
      }
      setActiveBusiness(target);
      setSelectedWorkspaceId(user.id, target.id);
      setWorkspaceStatus("ready");
      if (pathname !== "/") router.push("/");
    },
    [businesses, pathname, router, user],
  );

  const openWorkspaceSelector = useCallback(() => {
    if (!user) return;
    setWorkspaceStatus("selecting");
  }, [user]);

  const openOnboarding = useCallback(() => {
    if (!user) return;
    setWorkspaceStatus("onboarding");
  }, [user]);

  const registerBusiness = useCallback(
    async (input: BusinessCreate) => {
      if (!user) return;
      const created = await businessesApi.create(input);
      toast.success("Business registered", { description: `Welcome to ${created.name}.` });
      await loadWorkspaces(user.id, created.id);
      if (pathname !== "/") router.push("/");
    },
    [loadWorkspaces, pathname, router, user],
  );

  const reloadBusinesses = useCallback(async () => {
    if (!user) return;
    await loadWorkspaces(user.id, activeBusiness?.id);
  }, [activeBusiness?.id, loadWorkspaces, user]);

  const completeRecovery = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      const nextUser = { id: data.user.id, email: data.user.email ?? null };
      setUser(nextUser);
      setAuthStatus("authenticated");
      await loadWorkspaces(nextUser.id);
      router.push("/");
    } else {
      setAuthStatus("unauthenticated");
      router.push("/");
    }
  }, [loadWorkspaces, router]);

  const updateDiagnosticAuth = useCallback(() => {
    void syncDiagnosticOrMock();
  }, [syncDiagnosticOrMock]);

  const value = useMemo<AuthContextValue>(
    () => ({
      authStatus,
      user,
      businesses,
      activeBusiness,
      workspaceStatus,
      workspaceError,
      selectBusiness,
      openWorkspaceSelector,
      openOnboarding,
      registerBusiness,
      reloadBusinesses,
      completeRecovery,
      signOut,
      updateDiagnosticAuth,
    }),
    [
      activeBusiness,
      authStatus,
      businesses,
      completeRecovery,
      openOnboarding,
      openWorkspaceSelector,
      registerBusiness,
      reloadBusinesses,
      selectBusiness,
      signOut,
      updateDiagnosticAuth,
      user,
      workspaceError,
      workspaceStatus,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

