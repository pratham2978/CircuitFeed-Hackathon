import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

export function createInternalSupabaseFetch(publicUrl: string) {
  const internalUrl = (process.env.INTERNAL_SUPABASE_URL ?? "").trim().replace(/\/$/, "");
  if (!internalUrl || internalUrl === publicUrl) return undefined;

  return (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const rewritten = raw.startsWith(publicUrl) ? `${internalUrl}${raw.slice(publicUrl.length)}` : raw;
    if (typeof input === "string" || input instanceof URL) {
      return fetch(rewritten, init);
    }
    return fetch(new Request(rewritten, input), init);
  };
}

export async function createSupabaseServerClient() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/$/, "");
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
  if (!url || !anonKey) return null;

  const cookieStore = await cookies();
  const internalFetch = createInternalSupabaseFetch(url);

  return createServerClient(url, anonKey, {
    ...(internalFetch ? { global: { fetch: internalFetch } } : {}),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called inside a Server Component where setting cookies is handled by middleware.
        }
      },
    },
  });
}

