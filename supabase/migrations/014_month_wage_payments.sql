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
