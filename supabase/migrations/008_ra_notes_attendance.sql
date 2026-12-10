-- Running-account invoices, debit/credit notes, attendance register fields (FOLLOWUP / HAJARI)

ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS billing_mode TEXT DEFAULT 'standard';

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS invoice_kind TEXT DEFAULT 'tax',
  ADD COLUMN IF NOT EXISTS milestone_label TEXT,
  ADD COLUMN IF NOT EXISTS milestone_pct DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS certified_amount DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS previous_billed DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ra_number INTEGER;

ALTER TABLE attendance
  ADD COLUMN IF NOT EXISTS hajiri DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS crew_count DOUBLE PRECISION DEFAULT 1,
  ADD COLUMN IF NOT EXISTS work_done TEXT,
  ADD COLUMN IF NOT EXISTS site_label TEXT,
  ADD COLUMN IF NOT EXISTS advance_amount DOUBLE PRECISION DEFAULT 0;

CREATE TABLE IF NOT EXISTS account_notes (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL,
  note_type TEXT NOT NULL CHECK (note_type IN ('credit', 'debit')),
  party_type TEXT NOT NULL CHECK (party_type IN ('client', 'vendor')),
  party_id BIGINT NOT NULL,
  invoice_id BIGINT REFERENCES invoices(id) ON DELETE SET NULL,
  po_id BIGINT REFERENCES purchase_orders(id) ON DELETE SET NULL,
  note_date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount DOUBLE PRECISION NOT NULL,
  gst_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  tax_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  reason TEXT,
  created_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_account_notes_party ON account_notes(party_type, party_id, note_date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_quote_ra ON invoices(quotation_id, ra_number);
