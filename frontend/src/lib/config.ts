const mocksFlag = (process.env.NEXT_PUBLIC_USE_MOCKS ?? "").trim();
const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").trim().replace(/\/$/, "");

// NEXT_PUBLIC_USE_MOCKS: "true" = all mocked, "false" = all live, or a comma list of
// resource prefixes still mocked (e.g. "rfqs,quotations,approvals,purchase-orders").
const mockedResources = mocksFlag === "true" || mocksFlag === "false" || !mocksFlag
  ? []
  : mocksFlag.split(",").map((s) => s.trim()).filter(Boolean);

export const config = {
  apiBaseUrl,
  mcpEndpoint: (process.env.NEXT_PUBLIC_MCP_ENDPOINT ?? "").trim(),
  defaultBusinessId: (process.env.NEXT_PUBLIC_BUSINESS_ID ?? "").trim(),
  supabaseUrl: (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/$/, ""),
  supabaseAnonKey: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim(),
  allMocked: mocksFlag === "true" || !apiBaseUrl,
  mockedResources,
};

export function isMocked(path: string): boolean {
  if (config.allMocked) return true;
  const resource = path.replace(/^\//, "").split(/[/?]/)[0];
  if (path.includes("/api-keys")) return config.mockedResources.includes("api-keys");
  return config.mockedResources.includes(resource);
}

export function canReadResource(path: string, accessToken: string | null): boolean {
  return isMocked(path) || Boolean(accessToken);
}

export const anyMocked = () => config.allMocked || config.mockedResources.length > 0;
