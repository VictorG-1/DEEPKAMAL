ALTER TABLE attendance ADD COLUMN IF NOT EXISTS client_id BIGINT REFERENCES clients (id);
CREATE INDEX IF NOT EXISTS attendance_client_id_idx ON attendance (client_id);
