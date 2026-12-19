-- Secure RLS for DeepKamal.
-- App connects as deepkamal_app (DATABASE_URL), not PostgREST / Supabase Auth.
-- Goal: enable RLS, deny anon/authenticated/PUBLIC, allow only deepkamal_app.

BEGIN;

-- App role must not bypass RLS (PostgREST / leaked session). Access is via policies below.
DO $$
BEGIN
  ALTER ROLE deepkamal_app NOBYPASSRLS;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Could not ALTER ROLE deepkamal_app NOBYPASSRLS (need owner/superuser)';
END
$$;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO deepkamal_app;
GRANT CREATE ON SCHEMA public TO deepkamal_app;

DO $$
DECLARE
  t RECORD;
  pol RECORD;
BEGIN
  FOR t IN
    SELECT c.relname AS name, n.nspname AS schema, c.relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM PUBLIC', t.schema, t.name);
    EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM anon', t.schema, t.name);
    EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM authenticated', t.schema, t.name);
    BEGIN
      EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM authenticator', t.schema, t.name);
    EXCEPTION WHEN undefined_object THEN
      NULL;
    END;
    EXECUTE format('GRANT ALL ON TABLE %I.%I TO deepkamal_app', t.schema, t.name);
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', t.schema, t.name);
    EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY', t.schema, t.name);

    FOR pol IN
      SELECT p.polname
      FROM pg_policy p
      JOIN pg_class c ON c.oid = p.polrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = t.schema AND c.relname = t.name
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.polname, t.schema, t.name);
    END LOOP;

    EXECUTE format(
      'CREATE POLICY deepkamal_app_all ON %I.%I FOR ALL TO deepkamal_app USING (true) WITH CHECK (true)',
      t.schema, t.name
    );
  END LOOP;

  FOR t IN
    SELECT c.relname AS name, n.nspname AS schema
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'S'
  LOOP
    EXECUTE format('REVOKE ALL ON SEQUENCE %I.%I FROM PUBLIC', t.schema, t.name);
    EXECUTE format('REVOKE ALL ON SEQUENCE %I.%I FROM anon', t.schema, t.name);
    EXECUTE format('REVOKE ALL ON SEQUENCE %I.%I FROM authenticated', t.schema, t.name);
    EXECUTE format('GRANT ALL ON SEQUENCE %I.%I TO deepkamal_app', t.schema, t.name);
  END LOOP;
END
$$;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO deepkamal_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO deepkamal_app;

COMMIT;
