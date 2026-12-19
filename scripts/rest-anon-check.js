try {
  require('dotenv').config();
} catch (_) {}
const fs = require('fs');
const path = require('path');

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
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  const tables = ['users', 'clients', 'attendance', 'otp_codes', 'invoices'];
  const out = [];
  for (const t of tables) {
    const res = await fetch(`${url}/rest/v1/${t}?select=id&limit=1`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`
      }
    });
    const text = await res.text();
    let rows = null;
    try {
      const j = JSON.parse(text);
      rows = Array.isArray(j) ? j.length : null;
    } catch (_) {
      rows = null;
    }
    out.push({
      table: t,
      status: res.status,
      leaked: res.ok && rows !== null,
      bodyPreview: text.slice(0, 80)
    });
  }
  console.log(JSON.stringify({ urlHost: new URL(url).host, checks: out }, null, 2));
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: e.message }));
  process.exit(1);
});
