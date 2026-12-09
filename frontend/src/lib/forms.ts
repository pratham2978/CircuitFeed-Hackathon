import type { z } from "zod";

export type FieldErrors = Record<string, string>;

export function validate<S extends z.ZodTypeAny>(schema: S, input: unknown):
  | { success: true; data: z.output<S> }
  | { success: false; errors: FieldErrors } {
  const result = schema.safeParse(input);
  if (result.success) return { success: true, data: result.data };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!errors[key]) errors[key] = issue.message;
  }
  return { success: false, errors };
}

export const splitList = (value: string) =>
  value.split(",").map((s) => s.trim()).filter(Boolean);
