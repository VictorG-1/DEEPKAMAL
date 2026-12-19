try {
  require('dotenv').config();
} catch (_) {
  /* optional */
}
const db = require('../server/db');

(async () => {
  await db.exec(`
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
    )
  `);
  console.log('table ok');
  await db.exec(
    `CREATE INDEX IF NOT EXISTS idx_quote_rev_items ON quotation_revision_items (quotation_id, revision_no)`
  );
  console.log('index ok');
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
