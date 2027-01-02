-- Repair schema objects missing from the connected Supabase project and close
-- direct PostgREST table access for anon/authenticated. Apply as project owner.
-- The application uses the server-side deepkamal_app Postgres connection; it
-- does not use Supabase Auth/PostgREST directly from the browser.

BEGIN;

CREATE TABLE IF NOT EXISTS quotation_revision_items (
  id BIGSERIAL PRIMARY KEY,
  quotation_id BIGINT NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  revision_no INTEGER NOT NULL,
  material_id BIGINT,
  description TEXT,
  unit TEXT,
  qty DOUBLE PRECISION,
  rate DOUBLE PRECISION,
  amount DOUBLE PRECISION,
  sort_order INTEGER,
  sku TEXT,
  category TEXT,
  hsn TEXT,
  gst_pct DOUBLE PRECISION,
  tax_amount DOUBLE PRECISION,
  specs TEXT,
  discount_pct DOUBLE PRECISION DEFAULT 0,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_quote_rev_items
  ON quotation_revision_items (quotation_id, revision_no);

ALTER TABLE attendance
  ADD COLUMN IF NOT EXISTS client_id BIGINT REFERENCES clients (id);
CREATE INDEX IF NOT EXISTS attendance_client_id_idx ON attendance (client_id);

CREATE TABLE IF NOT EXISTS partner_wage_rates (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  daily_wage DOUBLE PRECISION NOT NULL DEFAULT 0,
  ta_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, month)
);
CREATE TABLE IF NOT EXISTS partner_wage_payments (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pay_date TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  details TEXT,
  created_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_partner_wage_rates_user ON partner_wage_rates (user_id, month);
CREATE INDEX IF NOT EXISTS idx_partner_wage_payments_user ON partner_wage_payments (user_id, pay_date);

-- Do not let the runtime credential create objects or bypass row policies.
ALTER ROLE deepkamal_app NOBYPASSRLS;
REVOKE ALL ON SCHEMA public FROM PUBLIC, anon, authenticated, deepkamal_app;
GRANT USAGE ON SCHEMA public TO deepkamal_app;

DO $$
DECLARE
  t RECORD;
  pol RECORD;
BEGIN
  FOR t IN
    SELECT c.relname AS name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t.name);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO deepkamal_app', t.name);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t.name);

    FOR pol IN
      SELECT p.polname
      FROM pg_policy p
      JOIN pg_class c ON c.oid = p.polrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = t.name
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.polname, t.name);
    END LOOP;

    EXECUTE format(
      'CREATE POLICY deepkamal_app_all ON public.%I FOR ALL TO deepkamal_app USING (true) WITH CHECK (true)',
      t.name
    );
  END LOOP;

  FOR t IN
    SELECT c.relname AS name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'S'
  LOOP
    EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM PUBLIC, anon, authenticated', t.name);
    EXECUTE format('GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.%I TO deepkamal_app', t.name);
  END LOOP;
END
$$;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO deepkamal_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO deepkamal_app;

COMMIT;
