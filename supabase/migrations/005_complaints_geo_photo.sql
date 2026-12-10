-- Complaint pin location, photo evidence, close OTP verification
ALTER TABLE complaints
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS location_accuracy DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS location_label TEXT,
  ADD COLUMN IF NOT EXISTS photo_data TEXT,
  ADD COLUMN IF NOT EXISTS close_verified_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_complaints_geo ON complaints(latitude, longitude)
  WHERE latitude IS NOT NULL AND longitude IS NOT NULL;
