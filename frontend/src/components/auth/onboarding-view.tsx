"use client";

import { useState } from "react";
import { ArrowLeft, Building2, Loader2, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { KavachMark } from "@/components/layout/kavach-mark";
import { Field } from "@/components/shared/states";
import { errorMessage } from "@/lib/api";
import { splitList, validate, type FieldErrors } from "@/lib/forms";
import { BusinessCreateSchema } from "@/lib/schemas";
import { useAuth } from "./auth-provider";

const SUGGESTED_CATEGORIES = [
  { value: "restaurant", label: "Restaurant" },
  { value: "produce", label: "Fresh Produce" },
  { value: "groceries", label: "Groceries" },
  { value: "logistics", label: "Logistics" },
  { value: "packaging", label: "Packaging" },
];

export function OnboardingView() {
  const { user, businesses, registerBusiness, openWorkspaceSelector, signOut } = useAuth();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("restaurant");
  const [location, setLocation] = useState("");
  const [contactEmail, setContactEmail] = useState(user?.email ?? "");
  const [description, setDescription] = useState("");
  const [capabilities, setCapabilities] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const result = validate(BusinessCreateSchema, {
      name,
      category,
      location,
      contact_email: contactEmail,
      description,
      capabilities: splitList(capabilities),
    });
    if (!result.success) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setPending(true);
    try {
      await registerBusiness(result.data);
    } catch (ex) {
      setSubmitError(errorMessage(ex));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-paper px-4 py-10" data-testid="onboarding-screen">
      <div className="mb-6 flex w-full max-w-2xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#C5E81F] bg-lime shadow-candy">
            <KavachMark className="h-5 w-5 text-ink" />
          </span>
          <span className="font-display text-xl font-medium text-ink">Kavach</span>
        </div>
        <div className="flex items-center gap-2">
          {businesses.length > 0 && (
            <Button variant="ghost" size="sm" onClick={openWorkspaceSelector} data-testid="onboarding-back-btn">
              <ArrowLeft className="h-4 w-4" /> Back to workspaces
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => void signOut()} data-testid="onboarding-signout-btn">
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>
      </div>

      <Card className="w-full max-w-2xl rounded-3xl border border-border bg-white shadow-card">
        <CardHeader>
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#C5E81F] bg-lime text-ink shadow-candy">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="font-display text-2xl font-medium text-ink">Set up your business profile</CardTitle>
              <CardDescription>
                {businesses.length === 0
                  ? "Tell suppliers and buyer agents who you are so we can open your workspace."
                  : "Register an additional business workspace under your account."}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4" data-testid="onboarding-form">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Business name" htmlFor="onboard-name" error={errors.name} className="sm:col-span-2">
                <Input
                  id="onboard-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Spice Route Bistro"
                  data-testid="onboard-name-input"
                />
              </Field>

              <Field label="Category" htmlFor="onboard-category" error={errors.category} className="sm:col-span-2">
                <div className="mb-1.5 flex flex-wrap gap-1.5">
                  {SUGGESTED_CATEGORIES.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setCategory(c.value)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                        category === c.value
                          ? "border-ink bg-ink text-white"
                          : "border-border bg-paper text-slate-600 hover:bg-[#EFECE3]"
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <Input
                  id="onboard-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="restaurant, produce, groceries…"
                  data-testid="onboard-category-input"
                />
              </Field>

              <Field label="City / Location" htmlFor="onboard-location" error={errors.location}>
                <Input
                  id="onboard-location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Bengaluru, Karnataka"
                  data-testid="onboard-location-input"
                />
              </Field>

              <Field label="Contact email" htmlFor="onboard-email" error={errors.contact_email}>
                <Input
                  id="onboard-email"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="orders@yourbusiness.com"
                  data-testid="onboard-email-input"
                />
              </Field>

              <Field
                label="What you buy or supply"
                htmlFor="onboard-capabilities"
                error={errors.capabilities}
                hint="Separate items with commas, e.g. fresh_produce, bulk_rice, cold_delivery"
                className="sm:col-span-2"
              >
                <Input
                  id="onboard-capabilities"
                  value={capabilities}
                  onChange={(e) => setCapabilities(e.target.value)}
                  placeholder="fresh_produce, dairy, next_day_delivery"
                  data-testid="onboard-capabilities-input"
                />
              </Field>

              <Field label="Short description" htmlFor="onboard-description" error={errors.description} className="sm:col-span-2">
                <Textarea
                  id="onboard-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  placeholder="Describe your kitchen, warehouse, or supply focus in plain words."
                  data-testid="onboard-description-input"
                />
              </Field>
            </div>

            {submitError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" data-testid="onboarding-error">
                {submitError}
              </div>
            )}

            <div className="flex justify-end pt-2">
              <Button type="submit" disabled={pending} data-testid="onboard-submit-btn">
                {pending && <Loader2 className="animate-spin" />}
                {pending ? "Creating workspace…" : "Create business & open workspace"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

