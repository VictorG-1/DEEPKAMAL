-- Snapshot of BOQ lines per quotation revision (before a new revision is saved)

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
