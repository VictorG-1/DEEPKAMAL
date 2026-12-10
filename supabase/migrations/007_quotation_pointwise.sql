-- Point-wise quoting, AutoCAD-linked quotes, with/without material mode
ALTER TABLE quotations
  ADD COLUMN IF NOT EXISTS pricing_mode TEXT DEFAULT 'with_material',
  ADD COLUMN IF NOT EXISTS drawing_notes TEXT;

CREATE TABLE IF NOT EXISTS quotation_rooms (
  id BIGSERIAL PRIMARY KEY,
  quotation_id BIGINT NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  room_name TEXT NOT NULL,
  point_type TEXT NOT NULL DEFAULT 'Electrical point',
  point_count DOUBLE PRECISION NOT NULL DEFAULT 0,
  rate_per_point DOUBLE PRECISION NOT NULL DEFAULT 0,
  amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  notes TEXT,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quotation_rooms_quote ON quotation_rooms(quotation_id, sort_order, id);
