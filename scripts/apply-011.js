try {
  require('dotenv').config();
} catch (_) {
  /* optional */
}
const fs = require('fs');
const path = require('path');
const db = require('../server/db');

(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '../supabase/migrations/011_quote_revision_boq.sql'), 'utf8');
  if (db.driver === 'sqlite') {
    require('../server/db-sqlite-migrate');
    console.log('sqlite migrate on boot');
  } else {
    const parts = sql
      .split(/;\s*\n/)
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith('--'));
    for (const stmt of parts) {
      try {
        await db.exec(stmt.endsWith(';') ? stmt : `${stmt};`);
        console.log('ok', stmt.slice(0, 70).replace(/\s+/g, ' '));
      } catch (err) {
        console.error('fail', err.message);
      }
    }
  }
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
