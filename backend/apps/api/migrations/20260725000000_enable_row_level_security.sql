-- Row level security for every application table.
-- The NestJS API connects as the backend admin role (bypasses RLS); the Data API
-- has no grants or policies here, so it cannot expose these tables.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
END
$$;
