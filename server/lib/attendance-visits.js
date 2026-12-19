const db = require('../db');

function isoDate(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return v.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  }
  const s = String(v).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  }
  return null;
}

function hajiriUnits(status, hajiri) {
  if (status === 'Absent') return 0;
  const n = Number(hajiri);
  if (Number.isFinite(n) && n > 0) return Math.round((n + Number.EPSILON) * 100) / 100;
  if (status === 'Half day') return 0.5;
  if (status === 'Present') return 1;
  return 0;
}

let clientColTried = false;
async function ensureAttendanceClientCol() {
  if (clientColTried) return;
  clientColTried = true;
  try {
    await db.prepare('ALTER TABLE attendance ADD COLUMN IF NOT EXISTS client_id INTEGER').run();
  } catch (_) {
    try {
      await db.prepare('ALTER TABLE attendance ADD COLUMN client_id INTEGER').run();
    } catch (_) {
      /* already present or no permission */
    }
  }
}

async function resolveClientLink({ clientId, siteId, siteLabel } = {}) {
  let cid = clientId ? Number(clientId) : null;
  let sid = siteId ? Number(siteId) : null;
  if (cid && !sid) {
    const site = await db.prepare('SELECT id FROM sites WHERE client_id = ? ORDER BY id LIMIT 1').get(cid);
    sid = site?.id || null;
  }
  if (!cid && sid) {
    const site = await db.prepare('SELECT client_id FROM sites WHERE id = ?').get(sid);
    cid = site?.client_id || null;
  }
  if (!cid && siteLabel) {
    const clients = await db.prepare('SELECT id, name, location FROM clients').all();
    const low = String(siteLabel).toLowerCase();
    const hit = clients.find((c) => {
      const n = String(c.name || '')
        .trim()
        .toLowerCase();
      return n.length >= 3 && low.includes(n);
    });
    if (hit) {
      cid = hit.id;
      if (!sid) {
        const site = await db.prepare('SELECT id FROM sites WHERE client_id = ? ORDER BY id LIMIT 1').get(cid);
        sid = site?.id || null;
      }
    }
  }
  return { clientId: cid || null, siteId: sid || null };
}

function mapVisit(r) {
  return {
    date: isoDate(r.date),
    status: r.status,
    hajiri: hajiriUnits(r.status, r.hajiri),
    siteLabel: r.site_label || null,
    workDone: r.work_done || null,
    userId: r.user_id,
    name: r.name,
    department: r.department || r.job_title || null
  };
}

async function visitsGroupedByClient(clients) {
  const list = Array.isArray(clients) ? clients : [];
  const empty = {};
  if (!list.length) return empty;
  try {
    const sites = await db.prepare('SELECT id, client_id FROM sites').all();
    const siteToClient = {};
    for (const s of sites) siteToClient[Number(s.id)] = Number(s.client_id);
    let rows = [];
    try {
      rows = await db
        .prepare(
          `SELECT a.date, a.status, a.hajiri, a.site_label, a.site_id, a.client_id, a.work_done,
                  u.id AS user_id, u.name, u.department, u.job_title
           FROM attendance a
           JOIN users u ON u.id = a.user_id
           WHERE a.status IN ('Present','Half day')
           ORDER BY a.date DESC`
        )
        .all();
    } catch (_) {
      rows = await db
        .prepare(
          `SELECT a.date, a.status, a.hajiri, a.site_label, a.site_id, a.work_done,
                  u.id AS user_id, u.name, u.department, u.job_title
           FROM attendance a
           JOIN users u ON u.id = a.user_id
           WHERE a.status IN ('Present','Half day')
           ORDER BY a.date DESC`
        )
        .all();
    }

    const byClient = {};
    for (const r of rows) {
      const matched = new Set();
      const cidDirect = r.client_id != null ? Number(r.client_id) : null;
      if (cidDirect) matched.add(cidDirect);
      if (r.site_id && siteToClient[Number(r.site_id)]) matched.add(siteToClient[Number(r.site_id)]);
      const label = String(r.site_label || '').toLowerCase();
      if (label) {
        for (const c of list) {
          const name = String(c.name || '')
            .trim()
            .toLowerCase();
          if (name.length >= 3 && label.includes(name)) matched.add(Number(c.id));
        }
      }
      const visit = mapVisit(r);
      for (const cid of matched) {
        if (!byClient[cid]) byClient[cid] = [];
        byClient[cid].push(visit);
      }
    }
    return byClient;
  } catch (_) {
    return empty;
  }
}

function summarizeVisits(visits) {
  const rows = Array.isArray(visits) ? visits : [];
  const people = [];
  const seen = new Set();
  const byPerson = {};
  let totalHajiri = 0;
  for (const v of rows) {
    const units = Number(v.hajiri) || 0;
    totalHajiri += units;
    const key = String(v.userId);
    if (!byPerson[key]) byPerson[key] = { userId: v.userId, name: v.name, hajiri: 0, visits: 0 };
    byPerson[key].hajiri += units;
    byPerson[key].visits += 1;
    if (seen.has(key)) continue;
    seen.add(key);
    people.push(v.name);
  }
  const round = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  return {
    visits: rows.slice(0, 80),
    visitCount: rows.length,
    peopleOnSite: people,
    peopleTotals: Object.values(byPerson).map((p) => ({
      ...p,
      hajiri: round(p.hajiri)
    })),
    totalHajiri: round(totalHajiri),
    lastVisitDate: rows[0]?.date || null
  };
}

module.exports = {
  isoDate,
  ensureAttendanceClientCol,
  resolveClientLink,
  visitsGroupedByClient,
  summarizeVisits
};
