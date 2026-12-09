"use client";

import { AlertTriangle, Loader2, LogOut, RotateCw } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AuthProvider, useAuth } from "@/components/auth/auth-provider";
import { AuthScreen } from "@/components/auth/auth-screen";
import { OnboardingView } from "@/components/auth/onboarding-view";
import { WorkspaceSelectorView } from "@/components/auth/workspace-selector-view";
import { KavachMark } from "./kavach-mark";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

function LoadingScreen({ label }: { label: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-paper px-4" data-testid="auth-loading-screen">
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#C5E81F] bg-lime shadow-candy">
        <KavachMark className="h-6 w-6 text-ink" />
      </span>
      <div className="flex items-center gap-2 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>{label}</span>
      </div>
    </div>
  );
}

function WorkspaceErrorScreen({ message }: { message: string }) {
  const { reloadBusinesses, signOut } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4" data-testid="workspace-error-screen">
      <Card className="flex w-full max-w-md flex-col items-center gap-4 rounded-3xl border border-border bg-white p-6 text-center shadow-card">
        <AlertTriangle className="h-7 w-7 text-red-500" />
        <div>
          <h1 className="font-display text-2xl font-medium text-ink">Unable to load workspaces</h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">{message}</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button size="sm" onClick={() => void reloadBusinesses()} data-testid="workspace-retry-btn">
            <RotateCw className="h-4 w-4" /> Retry
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void signOut()} data-testid="workspace-error-signout-btn">
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>
      </Card>
    </div>
  );
}

function AppGate({ children }: { children: React.ReactNode }) {
  const { authStatus, workspaceStatus, workspaceError, activeBusiness } = useAuth();

  if (authStatus === "loading") {
    return <LoadingScreen label="Checking your session…" />;
  }
  if (authStatus === "unauthenticated" || authStatus === "recovery") {
    return <AuthScreen />;
  }
  if (workspaceStatus === "idle" || workspaceStatus === "loading") {
    return <LoadingScreen label="Loading your business workspace…" />;
  }
  if (workspaceStatus === "error") {
    return <WorkspaceErrorScreen message={workspaceError ?? "Could not reach the business membership service."} />;
  }
  if (workspaceStatus === "onboarding") {
    return <OnboardingView />;
  }
  if (workspaceStatus === "selecting" || !activeBusiness) {
    return <WorkspaceSelectorView />;
  }

  return (
    <div key={activeBusiness.id} className="min-h-screen">
      <Sidebar />
      <div className="lg:pl-[248px]">
        <Topbar />
        <main className="mx-auto w-full max-w-[1400px] px-4 pb-16 pt-6 sm:px-6 lg:pt-8" data-testid="app-main">
          {children}
        </main>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <TooltipProvider delayDuration={200}>
      <AuthProvider>
        <AppGate>{children}</AppGate>
      </AuthProvider>
      <Toaster />
    </TooltipProvider>
  );
}
