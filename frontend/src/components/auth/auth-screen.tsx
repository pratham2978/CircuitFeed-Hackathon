"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, MailCheck, Shield } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { KavachMark } from "@/components/layout/kavach-mark";
import { Field } from "@/components/shared/states";
import { config } from "@/lib/config";
import { setDiagnosticSession } from "@/lib/session";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useAuth } from "./auth-provider";

type AuthView = "signin" | "signup" | "verify_email" | "forgot" | "reset_sent" | "recovery";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IS_DEV = process.env.NODE_ENV !== "production";

export function AuthScreen({ initialView = "signin" }: { initialView?: AuthView }) {
  const { authStatus, completeRecovery, updateDiagnosticAuth } = useAuth();
  const [view, setView] = useState<AuthView>(authStatus === "recovery" ? "recovery" : initialView);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Developer-only diagnostic state (hidden from production builds).
  const [diagToken, setDiagToken] = useState("");
  const [diagBizId, setDiagBizId] = useState(config.defaultBusinessId);

  const activeView: AuthView = authStatus === "recovery" ? "recovery" : view;

  const switchView = (next: AuthView) => {
    setError(null);
    setPassword("");
    setConfirmPassword("");
    setView(next);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim();
    if (!EMAIL_RE.test(trimmedEmail)) return setError("Please enter a valid email address.");
    if (!password) return setError("Please enter your password.");

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return setError("Authentication service is not configured.");

    setBusy(true);
    try {
      const { error: authErr } = await supabase.auth.signInWithPassword({ email: trimmedEmail, password });
      if (authErr) {
        if (authErr.message.toLowerCase().includes("email not confirmed")) {
          setError("Please verify your email address using the link sent to your inbox before signing in.");
        } else {
          setError(authErr.message || "Unable to sign in with those credentials.");
        }
        return;
      }
      setPassword("");
    } catch (ex) {
      setError((ex as Error).message || "Unable to reach the sign-in service.");
    } finally {
      setBusy(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim();
    if (!EMAIL_RE.test(trimmedEmail)) return setError("Please enter a valid email address.");
    if (password.length < 6) return setError("Password must be at least 6 characters.");
    if (password !== confirmPassword) return setError("Passwords do not match.");

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return setError("Authentication service is not configured.");

    setBusy(true);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: origin ? { emailRedirectTo: `${origin}/auth/callback` } : undefined,
      });
      if (signUpErr) {
        setError(signUpErr.message || "Could not create your account.");
        return;
      }
      setPassword("");
      setConfirmPassword("");
      if (!data.session) {
        setView("verify_email");
        toast.success("Account created", { description: "Check your email to confirm your address." });
      }
    } catch (ex) {
      setError((ex as Error).message || "Unable to create your account right now.");
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !email.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const { error: resendErr } = await supabase.auth.resend({ type: "signup", email: email.trim() });
      if (resendErr) return setError(resendErr.message);
      toast.success("Verification email sent", { description: `Sent a new confirmation link to ${email.trim()}.` });
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim();
    if (!EMAIL_RE.test(trimmedEmail)) return setError("Please enter the email address for your account.");

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return setError("Authentication service is not configured.");

    setBusy(true);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        trimmedEmail,
        origin ? { redirectTo: `${origin}/auth/callback?next=/reset-password` } : undefined,
      );
      if (resetErr) {
        setError(resetErr.message || "Could not send password reset email.");
        return;
      }
      setView("reset_sent");
    } catch (ex) {
      setError((ex as Error).message || "Unable to start password reset.");
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) return setError("New password must be at least 6 characters.");
    if (password !== confirmPassword) return setError("Passwords do not match.");

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return setError("Authentication service is not configured.");

    setBusy(true);
    try {
      const { error: updErr } = await supabase.auth.updateUser({ password });
      if (updErr) {
        setError(updErr.message || "Unable to update password.");
        return;
      }
      setPassword("");
      setConfirmPassword("");
      toast.success("Password updated");
      await completeRecovery();
    } catch (ex) {
      setError((ex as Error).message || "Unable to save new password.");
    } finally {
      setBusy(false);
    }
  };

  const handleDiagnosticSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanToken = diagToken.trim();
    const cleanBiz = diagBizId.trim();
    if (!cleanToken) return setError("Enter a bearer JWT for diagnostic testing.");
    if (cleanToken.startsWith("kav_")) return setError("Use a user JWT, not a kav_ MCP API key.");
    if (cleanBiz && !UUID_RE.test(cleanBiz)) return setError("Business ID must be a valid UUID.");
    setDiagnosticSession({ accessToken: cleanToken, businessId: cleanBiz });
    updateDiagnosticAuth();
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-paper px-4 py-10" data-testid="auth-screen">
      <div className="mb-7 flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#C5E81F] bg-lime shadow-candy">
          <KavachMark className="h-6 w-6 text-ink" />
        </span>
        <div>
          <p className="font-display text-2xl font-medium tracking-tight text-ink">Kavach × UnoRouter</p>
          <p className="text-xs text-slate-500">Policy-Governed Agentic Commerce Network</p>
        </div>
      </div>

      <Card className="w-full max-w-md rounded-3xl border border-border bg-white shadow-card" data-testid="auth-card">
        {activeView === "signin" && (
          <>
            <CardHeader>
              <div>
                <CardTitle className="font-display text-2xl font-medium text-ink">Sign in to workspace</CardTitle>
                <CardDescription>Tenant-isolated B2B procurement, hosted UnoRouter agents, and audit trails.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSignIn} noValidate className="flex flex-col gap-4" data-testid="signin-form">
                <Field label="Email address" htmlFor="signin-email">
                  <Input
                    id="signin-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@yourbusiness.com"
                    data-testid="signin-email-input"
                  />
                </Field>
                <Field label="Password" htmlFor="signin-password">
                  <Input
                    id="signin-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    data-testid="signin-password-input"
                  />
                </Field>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => switchView("forgot")}
                    className="text-xs font-medium text-slate-500 hover:text-ink hover:underline"
                    data-testid="goto-forgot-btn"
                  >
                    Forgot password?
                  </button>
                </div>
                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" data-testid="auth-error">
                    {error}
                  </div>
                )}
                <Button type="submit" disabled={busy} className="w-full" data-testid="signin-submit-btn">
                  {busy ? <Loader2 className="animate-spin" /> : <ArrowRight />}
                  {busy ? "Signing in…" : "Sign in"}
                </Button>
                <div className="border-t border-border pt-4 text-center text-xs text-slate-500">
                  New to Kavach?{" "}
                  <button
                    type="button"
                    onClick={() => switchView("signup")}
                    className="font-semibold text-ink underline-offset-2 hover:underline"
                    data-testid="goto-signup-btn"
                  >
                    Create a business account
                  </button>
                </div>
              </form>
            </CardContent>
          </>
        )}

        {activeView === "signup" && (
          <>
            <CardHeader>
              <div>
                <CardTitle className="font-display text-2xl font-medium text-ink">Create your account</CardTitle>
                <CardDescription>Start by creating your owner login. Next, you&apos;ll set up your business profile.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSignUp} noValidate className="flex flex-col gap-4" data-testid="signup-form">
                <Field label="Work email" htmlFor="signup-email">
                  <Input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@yourbusiness.com"
                    data-testid="signup-email-input"
                  />
                </Field>
                <Field label="Password" htmlFor="signup-password" hint="At least 6 characters">
                  <Input
                    id="signup-password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a password"
                    data-testid="signup-password-input"
                  />
                </Field>
                <Field label="Confirm password" htmlFor="signup-confirm">
                  <Input
                    id="signup-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat your password"
                    data-testid="signup-confirm-input"
                  />
                </Field>
                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" data-testid="auth-error">
                    {error}
                  </div>
                )}
                <Button type="submit" disabled={busy} className="w-full" data-testid="signup-submit-btn">
                  {busy ? <Loader2 className="animate-spin" /> : <ArrowRight />}
                  {busy ? "Creating account…" : "Create account"}
                </Button>
                <div className="border-t border-border pt-4 text-center text-xs text-slate-500">
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => switchView("signin")}
                    className="font-semibold text-ink underline-offset-2 hover:underline"
                    data-testid="goto-signin-btn"
                  >
                    Sign in
                  </button>
                </div>
              </form>
            </CardContent>
          </>
        )}

        {activeView === "verify_email" && (
          <CardContent className="flex flex-col items-center gap-4 py-8 text-center" data-testid="verify-email-state">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#B8EB4A] bg-lime-soft text-[#143805]">
              <MailCheck className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-medium text-ink">Check your email</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                We sent a confirmation link to <strong className="text-ink">{email}</strong>. Open the link in your inbox to activate your account.
              </p>
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Button variant="secondary" size="sm" disabled={busy} onClick={handleResendVerification} data-testid="resend-verification-btn">
                {busy ? "Sending…" : "Resend link"}
              </Button>
              <Button size="sm" onClick={() => switchView("signin")} data-testid="verify-back-signin-btn">
                Back to sign in
              </Button>
            </div>
          </CardContent>
        )}

        {activeView === "forgot" && (
          <>
            <CardHeader>
              <div>
                <CardTitle className="font-display text-2xl font-medium text-ink">Reset your password</CardTitle>
                <CardDescription>Enter the email linked to your Kavach account and we&apos;ll send a reset link.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleForgotPassword} noValidate className="flex flex-col gap-4" data-testid="forgot-form">
                <Field label="Email address" htmlFor="forgot-email">
                  <Input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@yourbusiness.com"
                    data-testid="forgot-email-input"
                  />
                </Field>
                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" data-testid="auth-error">
                    {error}
                  </div>
                )}
                <Button type="submit" disabled={busy} className="w-full" data-testid="forgot-submit-btn">
                  {busy ? <Loader2 className="animate-spin" /> : <ArrowRight />}
                  {busy ? "Sending link…" : "Send reset link"}
                </Button>
                <button
                  type="button"
                  onClick={() => switchView("signin")}
                  className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 hover:text-ink"
                  data-testid="forgot-back-signin-btn"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
                </button>
              </form>
            </CardContent>
          </>
        )}

        {activeView === "reset_sent" && (
          <CardContent className="flex flex-col items-center gap-4 py-8 text-center" data-testid="reset-sent-state">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#B8EB4A] bg-lime-soft text-[#143805]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-medium text-ink">Reset email sent</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                If an account exists for <strong className="text-ink">{email}</strong>, you&apos;ll receive a password reset link shortly.
              </p>
            </div>
            <Button size="sm" onClick={() => switchView("signin")} data-testid="reset-sent-back-btn">
              Back to sign in
            </Button>
          </CardContent>
        )}

        {activeView === "recovery" && (
          <>
            <CardHeader>
              <div>
                <CardTitle className="font-display text-2xl font-medium text-ink">Choose a new password</CardTitle>
                <CardDescription>Set a new password for your Kavach account to continue.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handlePasswordUpdate} noValidate className="flex flex-col gap-4" data-testid="recovery-form">
                <Field label="New password" htmlFor="recovery-password" hint="At least 6 characters">
                  <Input
                    id="recovery-password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter a new password"
                    data-testid="recovery-password-input"
                  />
                </Field>
                <Field label="Confirm new password" htmlFor="recovery-confirm">
                  <Input
                    id="recovery-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat your new password"
                    data-testid="recovery-confirm-input"
                  />
                </Field>
                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" data-testid="auth-error">
                    {error}
                  </div>
                )}
                <Button type="submit" disabled={busy} className="w-full" data-testid="recovery-submit-btn">
                  {busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
                  {busy ? "Saving password…" : "Update password"}
                </Button>
              </form>
            </CardContent>
          </>
        )}
      </Card>

      <p className="mt-6 flex items-center gap-1.5 text-[11px] text-slate-500">
        <Shield className="h-3.5 w-3.5 text-emerald-600" />
        Every agent action runs inside your business policies and approval rules.
      </p>

      {IS_DEV && activeView === "signin" && (
        <details className="mt-6 w-full max-w-md rounded-2xl border border-dashed border-border bg-white/60 px-4 py-2.5 text-xs text-slate-500" data-testid="dev-diagnostic-panel">
          <summary className="cursor-pointer select-none font-medium text-slate-600 hover:text-ink">
            Developer diagnostic session (dev only)
          </summary>
          <form onSubmit={handleDiagnosticSubmit} className="mt-3 flex flex-col gap-2.5">
            <Input
              type="password"
              value={diagToken}
              onChange={(e) => setDiagToken(e.target.value)}
              placeholder="Supabase JWT access token"
              data-testid="diag-jwt-input"
            />
            <Input
              value={diagBizId}
              onChange={(e) => setDiagBizId(e.target.value)}
              placeholder="Optional business UUID"
              data-testid="diag-biz-input"
            />
            <Button type="submit" variant="secondary" size="sm" data-testid="diag-submit-btn">
              Apply diagnostic token
            </Button>
          </form>
        </details>
      )}
    </div>
  );
}

