import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { createInternalSupabaseFetch } from "./server";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/$/, "");
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
  if (!url || !anonKey) return response;

  const internalFetch = createInternalSupabaseFetch(url);

  const supabase = createServerClient(url, anonKey, {
    ...(internalFetch ? { global: { fetch: internalFetch } } : {}),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Refreshes expired auth tokens and writes updated cookies cleanly onto the response.
  await supabase.auth.getUser().catch(() => null);
  return response;
}

