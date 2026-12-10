/**
 * Deactivate all previous materials and load printed UOM catalog.
 * Usage: node scripts/replace-materials.js
 */
try {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
} catch (_) {
  /* optional */
}
const db = require('../server/db');
const { toBarcode } = require('../server/lib/barcode');
const catalog = require('../server/materials-catalog');

async function main() {
  console.log('Catalog items:', catalog.length);
  await db.prepare(`UPDATE materials SET active = 0`).run();
  console.log('Deactivated previous materials');

  // Drop stock rows for inactive materials (inventory PK is material_id)
  try {
    await db
      .prepare(
        `DELETE FROM inventory_stock WHERE material_id IN (SELECT id FROM materials WHERE active = 0)`
      )
      .run();
  } catch (_) {
    try {
      await db
        .prepare(`DELETE FROM stock WHERE material_id IN (SELECT id FROM materials WHERE active = 0)`)
        .run();
    } catch (__) {
      /* table name may differ */
    }
  }

  await db.prepare(`UPDATE quotation_items SET material_id = NULL WHERE material_id IN (SELECT id FROM materials WHERE active = 0)`).run().catch(() => {});
  await db.prepare(`UPDATE purchase_order_items SET material_id = NULL WHERE material_id IN (SELECT id FROM materials WHERE active = 0)`).run().catch(() => {});

  const upsert = db.prepare(`
    INSERT INTO materials (sku, category, name, unit, rate, gst_pct, description, color_name, color_hex, barcode, active, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    ON CONFLICT(sku) DO UPDATE SET
      category = excluded.category,
      name = excluded.name,
      unit = excluded.unit,
      rate = excluded.rate,
      gst_pct = excluded.gst_pct,
      description = excluded.description,
      barcode = excluded.barcode,
      active = 1,
      sort_order = excluded.sort_order
  `);

  await db.transaction(async () => {
    for (let i = 0; i < catalog.length; i++) {
      const [sku, category, name, unit, rate, gst, description, colorName, colorHex] = catalog[i];
      await upsert.run(
        sku,
        category,
        name,
        unit,
        rate,
        gst,
        description || null,
        colorName || null,
        colorHex || null,
        toBarcode(sku),
        i + 1
      );
    }
  });

  const active = (await db.prepare(`SELECT COUNT(*) AS c FROM materials WHERE active = 1`).get()).c;
  const cats = await db
    .prepare(`SELECT category, COUNT(*) AS c FROM materials WHERE active = 1 GROUP BY category ORDER BY category`)
    .all();
  console.log('Active materials:', active);
  console.log(cats);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
