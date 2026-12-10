-- Customer complaints
CREATE TABLE IF NOT EXISTS complaints (
  id BIGSERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  customer_user_id BIGINT REFERENCES users(id),
  client_id BIGINT REFERENCES clients(id),
  order_id BIGINT,
  ticket_code TEXT,
  category TEXT NOT NULL DEFAULT 'Service',
  subject TEXT NOT NULL,
  details TEXT,
  priority TEXT NOT NULL DEFAULT 'Normal',
  status TEXT NOT NULL DEFAULT 'Open',
  resolution_notes TEXT,
  assigned_user_id BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_complaints_customer ON complaints(customer_user_id);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
CREATE INDEX IF NOT EXISTS idx_complaints_created ON complaints(created_at DESC);
