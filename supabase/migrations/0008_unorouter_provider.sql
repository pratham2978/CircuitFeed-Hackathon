BEGIN;

DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT c.conname INTO constraint_name
  FROM pg_constraint c
  WHERE c.conrelid = 'public.agent_configuration_versions'::regclass
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%provider%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.agent_configuration_versions DROP CONSTRAINT %I', constraint_name);
  END IF;
END $$;

ALTER TABLE public.agent_configuration_versions
  ADD CONSTRAINT agent_configuration_versions_provider_check
  CHECK (provider IN ('unorouter', 'gemini', 'groq'));

COMMIT;
