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
  const q = async (sql) => (await client.query(sql)).rows;
  const members = await q(`
    SELECT r.rolname AS role, m.rolname AS member
    FROM pg_auth_members am
    JOIN pg_roles r ON r.oid = am.roleid
    JOIN pg_roles m ON m.oid = am.member
    WHERE r.rolname IN ('postgres','deepkamal_app') OR m.rolname IN ('postgres','deepkamal_app')
  `);
  const schema = await q(`
    SELECT grantee, privilege_type
    FROM information_schema.usage_privileges
    WHERE object_schema = 'public' OR object_name = 'public'
  `);
  const schemaAcl = await q(`
    SELECT nspname, nspacl::text
    FROM pg_namespace WHERE nspname = 'public'
  `);
  const tableAcl = await q(`
    SELECT relname, relacl::text
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r'
    ORDER BY 1
  `);
  const anonPriv = await q(`
    SELECT c.relname,
      has_table_privilege('anon', c.oid, 'SELECT') AS anon_select,
      has_table_privilege('authenticated', c.oid, 'SELECT') AS auth_select,
      has_table_privilege('public', c.oid, 'SELECT') AS public_select
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r'
    ORDER BY 1
  `);
  const policies = await q(`
    SELECT tablename, policyname, roles::text, cmd
    FROM pg_policies WHERE schemaname='public' ORDER BY 1,2
  `);
  const infoGrants = await q(`
    SELECT table_name, grantee, privilege_type
    FROM information_schema.table_privileges
    WHERE table_schema = 'public' AND table_name = 'users'
    ORDER BY 2, 3
  `);
  console.log(JSON.stringify({
    schemaAcl,
    usersAcl: tableAcl.filter((t) => t.relname === 'users'),
    infoGrants,
    usersAnon: anonPriv.find((r) => r.relname === 'users'),
    openCount: anonPriv.filter((r) => r.anon_select || r.auth_select).length
  }, null, 2));
  await client.end();
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: e.message }));
  process.exit(1);
});
