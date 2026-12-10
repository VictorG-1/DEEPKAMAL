try {
  require('dotenv').config();
} catch (_) {
  /* optional */
}
const db = require('../server/db');

(async () => {
  const stmts = [
    `ALTER TABLE quotation_items ADD COLUMN IF NOT EXISTS discount_pct DOUBLE PRECISION DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS hidden_in_attendance INTEGER DEFAULT 0`
  ];
  if (db.driver === 'sqlite') {
    const migrate = require('../server/db-sqlite-migrate');
    console.log('sqlite migrate already ran on boot');
  } else {
    for (const sql of stmts) {
      try {
        await db.exec(sql);
        console.log('ok', sql.slice(0, 60));
      } catch (err) {
        console.error('fail', sql, err.message);
      }
    }
  }
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
