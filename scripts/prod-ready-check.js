/** Quick readiness probe against the same Supabase DB production uses. */
require('../server/db');
const db = require('../server/db');
const { loadEnv } = require('../server/lib/supabase');
const { combirdsConfigured } = require('../server/lib/combirds-sms');

(async () => {
  const env = loadEnv();
  const out = { ok: true, checks: [] };
  function add(name, pass, detail) {
    out.checks.push({ name, pass, detail });
    if (!pass) out.ok = false;
  }

  add('DATABASE_URL', Boolean(env.DATABASE_URL), env.DATABASE_URL ? 'set (:' + (env.DATABASE_URL.includes(':6543') ? '6543 ok' : 'check port') + ')' : 'missing');
  add('JWT_SECRET', Boolean(env.JWT_SECRET), env.JWT_SECRET ? 'set' : 'missing');
  add('COMBIRDS_API_KEY', Boolean(env.COMBIRDS_API_KEY), combirdsConfigured() ? 'local SMS ready' : 'not in this .env');

  try {
    const users = await db.prepare('SELECT COUNT(*) AS c FROM users').get();
    add('users table', Number(users.c) > 0, `${users.c} users`);
  } catch (e) {
    add('users table', false, e.message);
  }

  try {
    const owner = await db.prepare(`SELECT email, phone, role FROM users WHERE email = 'owner@deepkamal.in'`).get();
    add('owner account', Boolean(owner && owner.phone && String(owner.phone).length === 10), owner || 'missing');
  } catch (e) {
    add('owner account', false, e.message);
  }

  for (const table of ['otp_codes', 'ticket_crew']) {
    try {
      const row = await db.prepare(`SELECT to_regclass('public.${table}') AS t`).get();
      add(table, Boolean(row?.t), row?.t || 'missing');
    } catch (e) {
      add(table, false, e.message);
    }
  }

  // Login challenge smoke (no HTTP server) — password check only
  const bcrypt = require('bcryptjs');
  const user = await db.prepare(`SELECT * FROM users WHERE email = 'owner@deepkamal.in'`).get();
  add('owner password', user && bcrypt.compareSync('DeepKamal@1', user.password_hash), 'DeepKamal@1');

  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
