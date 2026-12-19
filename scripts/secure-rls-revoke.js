try {
  require('dotenv').config();
} catch (_) {}
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

function loadDotenv() {
  const envPath = path.join(__dirname, '..', '.env');
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    if (process.env[m[1]] == null || process.env[m[1]] === '') {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}

async function main() {
  loadDotenv();
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });
  await client.connect();
  const stmts = [
    'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon',
    'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated',
    'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC',
    'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon',
    'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated',
    'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC',
    'REVOKE ALL ON SCHEMA public FROM anon',
    'REVOKE ALL ON SCHEMA public FROM authenticated',
    'REVOKE ALL ON SCHEMA public FROM PUBLIC'
  ];
  const results = [];
  for (const sql of stmts) {
    try {
      await client.query(sql);
      results.push({ sql, ok: true });
    } catch (e) {
      results.push({ sql, ok: false, error: e.message });
    }
  }
  const check = await client.query(`
    SELECT c.relname,
      has_table_privilege('anon', c.oid, 'SELECT') AS anon_select,
      has_table_privilege('authenticated', c.oid, 'SELECT') AS auth_select
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r'
    ORDER BY 1
  `);
  const stillOpen = check.rows.filter((r) => r.anon_select || r.auth_select).map((r) => r.relname);
  const usersOk = await client.query('SELECT COUNT(*)::int AS c FROM users');
  console.log(JSON.stringify({ results, stillOpen, stillOpenCount: stillOpen.length, appUsersCount: usersOk.rows[0].c }, null, 2));
  await client.end();
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: e.message }));
  process.exit(1);
});
