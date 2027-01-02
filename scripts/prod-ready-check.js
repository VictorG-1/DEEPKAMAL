/** Quick readiness probe against the same Supabase DB production uses. */
require('../server/db');
const db = require('../server/db');
const { loadEnv } = require('../server/lib/supabase');
const { combirdsConfigured } = require('../server/lib/combirds-sms');
const { auditSchema } = require('../server/lib/schema-audit');

(async () => {
  const env = loadEnv();
  const out = { ok: true, checks: [] };
  function add(name, pass, detail) {
    out.checks.push({ name, pass, detail });
    if (!pass) out.ok = false;
  }

  add('DATABASE_URL', Boolean(env.DATABASE_URL), env.DATABASE_URL ? 'set (:' + (env.DATABASE_URL.includes(':6543') ? '6543 ok' : 'check port') + ')' : 'missing');
  const jwtSecret = String(env.JWT_SECRET || '');
  const validJwtSecret = jwtSecret.length >= 32 && !/change[-_ ]?me|default|dev-secret/i.test(jwtSecret);
  add('JWT_SECRET', validJwtSecret, validJwtSecret ? 'strong-length configured' : 'missing, placeholder, or too short');
  add('COMBIRDS_API_KEY', Boolean(env.COMBIRDS_API_KEY), combirdsConfigured() ? 'local SMS ready' : 'not in this .env');

  try {
    const users = await db.prepare('SELECT COUNT(*) AS c FROM users').get();
    add('users table', Number(users.c) > 0, `${users.c} users`);
  } catch (e) {
    add('users table', false, e.message);
  }

  try {
    const owner = await db.prepare(`SELECT id, phone, role FROM users WHERE email = 'owner@deepkamal.in'`).get();
    add('owner account', Boolean(owner && owner.role === 'admin' && owner.phone && String(owner.phone).length === 10), owner ? 'configured' : 'missing');
  } catch (e) {
    add('owner account', false, e.message);
  }

  try {
    const schema = await auditSchema(db);
    const schemaOk = schema.ok && Boolean(schema.database.public_usage);
    const security = schema.securitySummary;
    const details = [];
    if (schema.missingTables.length) details.push(`missing tables: ${schema.missingTables.join(', ')}`);
    if (schema.missingColumns.length) details.push(`missing columns: ${schema.missingColumns.join(', ')}`);
    if (security && !security.ok) {
      details.push(`security: RLS off on ${security.rlsDisabled}/${security.tableCount} tables; anon can select ${security.rlsOffAnonReadable.length}; app bypasses RLS=${Boolean(schema.database.bypass_rls)}`);
    }
    const detail = schemaOk
      ? `${schema.publicTableCount} public tables match ${schema.migrationCount} migrations; RLS/security checks pass`
      : details.join('; ') || 'public schema privileges are incomplete';
    add('database schema', schemaOk, detail);
  } catch (e) {
    add('database schema', false, e.message);
  }

  console.log(JSON.stringify(out, null, 2));
  await db.close();
  process.exit(out.ok ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
