CREATE TABLE public.agent_configuration_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.agents(id),
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  version integer NOT NULL CHECK (version > 0),
  provider text NOT NULL CHECK (provider IN ('gemini','groq')),
  model text NOT NULL,
  instructions text NOT NULL,
  max_cost_usd numeric(12,6) NOT NULL DEFAULT 0.25 CHECK (max_cost_usd > 0),
  timeout_seconds integer NOT NULL DEFAULT 30 CHECK (timeout_seconds BETWEEN 1 AND 120),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agent_id,version)
);
CREATE INDEX agent_configuration_business_idx ON public.agent_configuration_versions(business_id,agent_id,version DESC);

CREATE TABLE public.agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  agent_id uuid NOT NULL REFERENCES public.agents(id),
  configuration_id uuid NOT NULL REFERENCES public.agent_configuration_versions(id),
  trace_id uuid NOT NULL DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed','cancelled')),
  request jsonb NOT NULL,
  result jsonb,
  error_code text,
  attempt_count integer NOT NULL DEFAULT 0,
  estimated_cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  idempotency_key text,
  lease_until timestamptz,
  cancel_requested boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  UNIQUE (business_id,agent_id,idempotency_key)
);
CREATE INDEX agent_runs_claim_idx ON public.agent_runs(status,lease_until,created_at);
CREATE TABLE public.agent_run_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.agent_runs(id),
  sequence integer NOT NULL,
  kind text NOT NULL,
  status text NOT NULL CHECK (status IN ('started','completed','failed')),
  input jsonb,
  output jsonb,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id,sequence)
);
CREATE TABLE public.agent_run_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES public.agent_runs(id),
  event_type text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_run_events_run_idx ON public.agent_run_events(run_id,id);
