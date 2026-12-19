/**
 * Inspect / apply RLS on DeepKamal Postgres (DATABASE_URL).
 * Usage:
 *   node scripts/secure-rls.js
 *   node scripts/secure-rls.js --apply
 */
try {
  require('dotenv').config();
} catch (_) {
  /* optional */
}

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

function loadDotenv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    if (process.env[m[1]] == null || process.env[m[1]] === '') {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}

function connectionString() {
  loadDotenv();
  const url = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return url;
}

function hostHint(url) {
  try {
    const u = new URL(url);
    return { host: u.hostname, port: u.port, user: u.username, db: u.pathname.replace(/^\//, '').split('?')[0] };
  } catch {
    return { host: '(parse-error)' };
  }
}

async function inspect(client) {
  const who = await client.query(`
    SELECT current_user, current_database(),
           (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS rolbypassrls,
           (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS rolsuper
  `);
  const tables = await client.query(`
    SELECT n.nspname AS schema, c.relname AS table,
           pg_get_userbyid(c.relowner) AS owner,
           c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
    ORDER BY 1, 2
  `);
  const grants = await client.query(`
    SELECT table_name, grantee, string_agg(privilege_type, ',' ORDER BY privilege_type) AS privs
    FROM information_schema.role_table_grants
    WHERE table_schema = 'public'
      AND grantee IN ('anon', 'authenticated', 'authenticator', 'PUBLIC', 'public', 'deepkamal_app', 'postgres')
    GROUP BY 1, 2
    ORDER BY 1, 2
  `);
  const policies = await client.query(`
    SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
    ORDER BY 1, 2, 3
  `);
  return { who: who.rows[0], tables: tables.rows, grants: grants.rows, policies: policies.rows };
}

function summarize(info) {
  const rlsOff = info.tables.filter((t) => !t.rls).map((t) => t.table);
  const forceOff = info.tables.filter((t) => t.rls && !t.force_rls).map((t) => t.table);
  const owners = [...new Set(info.tables.map((t) => t.owner))];
  const leakGrants = info.grants.filter((g) =>
    ['anon', 'authenticated', 'authenticator', 'PUBLIC', 'public'].includes(g.grantee)
  );
  return {
    user: info.who,
    tableCount: info.tables.length,
    owners,
    rlsOff,
    forceOff,
    leakGrantCount: leakGrants.length,
    leakGrants: leakGrants.slice(0, 40),
    policyCount: info.policies.length
  };
}

async function apply(client) {
  const sqlPath = path.join(__dirname, '..', 'supabase', 'migrations', '013_secure_rls.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  await client.query(sql);
}

async function smoke(client) {
  const n = await client.query('SELECT COUNT(*)::int AS c FROM users');
  return n.rows[0].c;
}

async function main() {
  const applyMode = process.argv.includes('--apply');
  const url = connectionString();
  const hint = hostHint(url);
  const client = new Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false }
  });
  await client.connect();
  try {
    const before = summarize(await inspect(client));
    const out = {
      ok: true,
      apply: applyMode,
      conn: hint,
      before
    };
    if (applyMode) {
      await apply(client);
      const after = summarize(await inspect(client));
      out.after = after;
      out.usersCount = await smoke(client);
    }
    console.log(JSON.stringify(out, null, 2));
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err.message }, null, 2));
  process.exit(1);
});
