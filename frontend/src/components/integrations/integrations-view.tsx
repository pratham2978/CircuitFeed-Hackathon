"use client";

import { useState } from "react";
import { Loader2, Play, Plus, Radio, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FadeIn, PageHeader } from "@/components/shared/page-header";
import { CodeBlock, CopyButton } from "@/components/shared/copy";
import { ErrorState, ListSkeleton } from "@/components/shared/states";
import { UnoRouterRoutingPill } from "@/components/shared/unorouter-badge";
import { useAuth } from "@/components/auth/auth-provider";
import { ApiKeyTable } from "./api-key-table";
import { CreateKeyDialog } from "./create-key-dialog";
import { SecretRevealDialog } from "./secret-reveal-dialog";
import { apiKeysApi, errorMessage, unorouterApi } from "@/lib/api";
import { config, isMocked } from "@/lib/config";
import { useApi } from "@/lib/hooks/use-api";
import { MCP_TOOLS, mcpSnippet, type SnippetId } from "@/lib/mcp";
import type { ApiKey, ApiKeyCreate, ApiKeyCreated, UnoRouterRouteTestResponse } from "@/lib/schemas";

const SNIPPETS: { id: SnippetId; label: string }[] = [
  { id: "claude", label: "Claude Desktop" },
  { id: "python", label: "Python" },
  { id: "typescript", label: "TypeScript" },
  { id: "curl", label: "cURL" },
];

function EndpointCard() {
  const endpoint = config.mcpEndpoint || "<NEXT_PUBLIC_MCP_ENDPOINT not set>";
  return (
    <Card data-testid="mcp-endpoint-card">
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2"><Radio className="h-4 w-4 text-sky-400" /> Remote MCP endpoint</CardTitle>
          <CardDescription>Streamable HTTP · requires an OAuth 2.1 access token (`/.well-known/oauth-protected-resource/mcp`)</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center gap-2 rounded-2xl bg-ink px-3 py-2">
          <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-lime" data-testid="mcp-endpoint-url">{endpoint}</code>
          <CopyButton value={endpoint} testId="copy-mcp-endpoint-btn" />
        </div>
        <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div><dt className="text-slate-500">Transport</dt><dd className="mt-1 text-slate-200">Streamable HTTP</dd></div>
          <div><dt className="text-slate-500">MCP Auth</dt><dd className="mt-1 font-mono text-slate-200">OAuth 2.1 Bearer JWT</dd></div>
          <div><dt className="text-slate-500">Tenant binding</dt><dd className="mt-1 text-slate-200">business_id + agent_id claims</dd></div>
        </dl>
      </CardContent>
    </Card>
  );
}

function UnoRouterCard() {
  const live = !isMocked("/unorouter");
  const status = useApi(() => unorouterApi.status(), [], { enabled: live });
  const models = useApi(() => unorouterApi.models(), [], { enabled: live });
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<UnoRouterRouteTestResponse | null>(null);

  const runTest = async () => {
    setTesting(true);
    try {
      const res = await unorouterApi.routeTest();
      setTestResult(res);
      toast.success("UnoRouter routing verified", {
        description: `${res.routing.resolved_model} · ${res.routing.latency_ms} ms`,
      });
    } catch (e) {
      toast.error("Routing test failed", { description: errorMessage(e) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card className="mb-6 border-[#C5E81F]" data-testid="unorouter-gateway-card">
      <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-ink" /> UnoRouter Multi-Model Gateway
          </CardTitle>
          <CardDescription>
            Unified OpenAI-compatible routing across Gemini, Gemma, GPT, Claude, DeepSeek, and GLM with zero-bill :free enforcement.
          </CardDescription>
        </div>
        {live && (
          <Button
            size="sm"
            variant="lime"
            disabled={testing || !status.data?.configured}
            onClick={runTest}
            className="sm:ml-auto"
            data-testid="unorouter-route-test-btn"
          >
            {testing ? <Loader2 className="animate-spin" /> : <Play />} Test Multi-Model Routing
          </Button>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-4">
          <div className="rounded-xl border border-border bg-paper p-2.5">
            <p className="text-slate-500">Gateway Endpoint</p>
            <p className="mt-1 truncate font-mono text-slate-100">{status.data?.base_url ?? "https://api.unorouter.com/v1"}</p>
          </div>
          <div className="rounded-xl border border-border bg-paper p-2.5">
            <p className="text-slate-500">Billing Guardrail</p>
            <p className="mt-1 flex items-center gap-1 font-semibold text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" /> {status.data?.free_only === false ? "Custom" : "Strict :free Only ($0)"}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-paper p-2.5">
            <p className="text-slate-500">Primary Model</p>
            <p className="mt-1 truncate font-mono text-slate-100">{status.data?.default_model ?? "gemma-4-12b:free"}</p>
          </div>
          <div className="rounded-xl border border-border bg-paper p-2.5">
            <p className="text-slate-500">Available :free Models</p>
            <p className="tabular mt-1 font-semibold text-slate-100">{models.data?.total ?? "—"} models</p>
          </div>
        </div>
        {testResult && (
          <div className="rounded-2xl border border-border bg-white p-3 text-xs" data-testid="unorouter-route-test-result">
            <p className="font-medium text-ink">{testResult.message}</p>
            <UnoRouterRoutingPill routing={testResult.routing} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function IntegrationsView() {
  const { activeBusiness } = useAuth();
  const businessId = activeBusiness?.id ?? "";
  const canReadKeys = Boolean(businessId) || config.allMocked;
  const keys = useApi(() => apiKeysApi.list(businessId), [businessId], { enabled: canReadKeys });
  const [createOpen, setCreateOpen] = useState(false);
  const [created, setCreated] = useState<ApiKeyCreated | null>(null);
  const endpoint = config.mcpEndpoint || "https://<your-kavach-host>/mcp";

  const create = async (input: ApiKeyCreate) => {
    try {
      const res = await apiKeysApi.create(businessId, input);
      setCreateOpen(false);
      setCreated(res);
      keys.refetch();
    } catch (e) {
      toast.error("Could not create key", { description: errorMessage(e) });
    }
  };

  const revoke = async (key: ApiKey) => {
    try {
      await apiKeysApi.revoke(businessId, key.id);
      toast.success("Key revoked", { description: key.prefix });
      keys.refetch();
    } catch (e) {
      toast.error("Could not revoke key", { description: errorMessage(e) });
    }
  };

  return (
    <>
      <PageHeader
        title="Agent Integrations"
        description="Bring your own agent: connect UnoRouter multi-model agents, Claude, Python or TypeScript agents to Kavach over MCP."
        actions={<Button onClick={() => setCreateOpen(true)} data-testid="create-key-btn"><Plus /> Create API key</Button>}
      />

      <FadeIn><UnoRouterCard /></FadeIn>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <FadeIn><EndpointCard /></FadeIn>
        <FadeIn delay={0.05}>
          <Card className="h-full" data-testid="byoa-note-card">
            <CardHeader>
              <div>
                <CardTitle>Access vs. discoverability</CardTitle>
                <CardDescription>Two separate concepts</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 text-xs leading-relaxed text-slate-400 sm:grid-cols-2">
              <p><span className="font-medium text-slate-200">REST API keys &amp; MCP OAuth</span> — scoped `kav_` API keys authorize programmatic REST calls (`/api/v1`), while remote `/mcp/` agents authenticate via OAuth 2.1 PKCE tokens.</p>
              <p><span className="font-medium text-slate-200">Agent Registry</span> makes an agent discoverable to other businesses. An external MCP agent is not discoverable until you register it.</p>
            </CardContent>
          </Card>
        </FadeIn>
      </div>

      <FadeIn delay={0.1} className="mt-6">
        <Card data-testid="api-keys-card">
          <CardHeader>
            <div>
              <CardTitle>REST API keys</CardTitle>
              <CardDescription>Scoped `kav_` credentials for programmatic REST integrations · plaintext is never stored</CardDescription>
            </div>
          </CardHeader>
          {keys.loading && !keys.data ? <ListSkeleton rows={3} /> : keys.error ? <ErrorState message={keys.error} onRetry={keys.refetch} /> : (
            <ApiKeyTable keys={keys.data?.items ?? []} onRevoke={revoke} onCreate={() => setCreateOpen(true)} />
          )}
        </Card>
      </FadeIn>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <FadeIn delay={0.15}>
          <Card data-testid="client-snippets-card">
            <CardHeader>
              <div>
                <CardTitle>MCP client configuration</CardTitle>
                <CardDescription>Supply an OAuth 2.1 bearer token issued for this MCP resource</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="claude">
                <TabsList className="flex-wrap h-auto">
                  {SNIPPETS.map((s) => <TabsTrigger key={s.id} value={s.id} data-testid={`snippet-tab-${s.id}`}>{s.label}</TabsTrigger>)}
                </TabsList>
                {SNIPPETS.map((s) => (
                  <TabsContent key={s.id} value={s.id}>
                    <CodeBlock code={mcpSnippet(s.id, endpoint)} testId={`snippet-${s.id}`} />
                  </TabsContent>
                ))}
              </Tabs>
            </CardContent>
          </Card>
        </FadeIn>
        <FadeIn delay={0.2}>
          <Card data-testid="mcp-tools-card">
            <CardHeader>
              <div>
                <CardTitle>Available MCP tools</CardTitle>
                <CardDescription>Each call is scope-checked and audited</CardDescription>
              </div>
            </CardHeader>
            <Table>
              <TableHeader><TableRow><TableHead>Tool</TableHead><TableHead>Required scope</TableHead></TableRow></TableHeader>
              <TableBody>
                {MCP_TOOLS.map((t) => (
                  <TableRow key={t.name} title={t.description} data-testid={`mcp-tool-${t.name}`}>
                    <TableCell className="font-mono text-[12px] text-slate-200">{t.name}</TableCell>
                    <TableCell className="font-mono text-[11px] text-slate-400">{t.scope}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </FadeIn>
      </div>

      <CreateKeyDialog open={createOpen} onOpenChange={setCreateOpen} onSubmit={create} />
      <SecretRevealDialog created={created} onClose={() => setCreated(null)} />
    </>
  );
}
