"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/shared/states";
import { splitList, validate, type FieldErrors } from "@/lib/forms";
import { BusinessCreateSchema, type Business, type BusinessCreate } from "@/lib/schemas";

export function BusinessForm({ initial, submitLabel, onSubmit, idPrefix }: { initial?: Business; submitLabel: string; onSubmit: (data: BusinessCreate) => Promise<void>; idPrefix: string }) {
  const [values, setValues] = useState({
    name: initial?.name ?? "", category: initial?.category ?? "", location: initial?.location ?? "",
    contact_email: initial?.contact_email ?? "", description: initial?.description ?? "", capabilities: initial?.capabilities.join(", ") ?? "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const set = (k: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValues((v) => ({ ...v, [k]: e.target.value }));
  const id = (s: string) => `${idPrefix}-${s}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validate(BusinessCreateSchema, { ...values, capabilities: splitList(values.capabilities) });
    if (!result.success) return setErrors(result.errors);
    setErrors({});
    setPending(true);
    try {
      await onSubmit(result.data);
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4" data-testid={id("form")}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Business name" htmlFor={id("name")} error={errors.name} className="sm:col-span-2">
          <Input id={id("name")} value={values.name} onChange={set("name")} placeholder="e.g. KrishiSetu Direct" data-testid={id("name-input")} />
        </Field>
        <Field label="Category" htmlFor={id("category")} error={errors.category} hint="produce, groceries, logistics…">
          <Input id={id("category")} value={values.category} onChange={set("category")} data-testid={id("category-input")} />
        </Field>
        <Field label="Location" htmlFor={id("location")} error={errors.location}>
          <Input id={id("location")} value={values.location} onChange={set("location")} placeholder="City" data-testid={id("location-input")} />
        </Field>
        <Field label="Contact email" htmlFor={id("email")} error={errors.contact_email} className="sm:col-span-2">
          <Input id={id("email")} type="email" value={values.contact_email} onChange={set("contact_email")} data-testid={id("email-input")} />
        </Field>
        <Field label="Capabilities" htmlFor={id("capabilities")} error={errors.capabilities} hint="Comma separated, e.g. onions, next_day_delivery" className="sm:col-span-2">
          <Input id={id("capabilities")} value={values.capabilities} onChange={set("capabilities")} data-testid={id("capabilities-input")} />
        </Field>
        <Field label="Description" htmlFor={id("description")} error={errors.description} className="sm:col-span-2">
          <Textarea id={id("description")} value={values.description} onChange={set("description")} rows={3} data-testid={id("description-input")} />
        </Field>
      </div>
      <DialogFooter>
        <Button type="submit" disabled={pending} data-testid={id("submit-btn")}>
          {pending && <Loader2 className="animate-spin" />} {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
