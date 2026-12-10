-- Uploaded quotation PDFs / images (original, revised, supporting)
CREATE TABLE IF NOT EXISTS quotation_files (
  id BIGSERIAL PRIMARY KEY,
  quotation_id BIGINT NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'supporting',
  revision_no INTEGER NOT NULL DEFAULT 1,
  file_name TEXT NOT NULL,
  mime_type TEXT,
  file_data TEXT NOT NULL,
  notes TEXT,
  uploaded_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quotation_files_quote ON quotation_files(quotation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotation_files_kind ON quotation_files(quotation_id, kind);
