const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { setMonthWage, pickRate, loadAllRateRows, validMonth } = require('../lib/payroll');

const router = express.Router();

const DEPTS = ['Electrician', 'Helper', 'Fire', 'Office Staff', 'Plumber'];

function mapPerson(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email || '',
    phone: u.phone || '',
    role: u.role,
    initials: u.initials,
    avatarColor: u.avatar_color,
    jobTitle: u.job_title,
    team: u.team || '—',
    department: u.department || u.team || '',
    availability: u.availability,
    dailyWage: u.daily_wage,
    taRate: Number(u.ta_rate || 0),
    engagementType: u.engagement_type || 'daily_wage',
    paymentLocked: Boolean(u.payment_locked),
    retainedBalance: u.retained_balance || 0,
    kyc: {
      identity: u.kyc_identity,
      bank: u.kyc_bank,
      consent: u.kyc_consent,
      status: u.kyc_status
    },
    wageBalance: u.wage_balance,
    claimsThisMonth: u.claims_this_month,
    hiddenInAttendance:
      Number(u.hidden_in_attendance) === 1 || u.hidden_in_attendance === true || u.hidden_in_attendance === '1'
  };
}

function canManagePerson(req, user) {
  if (!user) return false;
  if (['admin', 'manager'].includes(req.user.role)) return true;
  return String(req.user.id) === String(user.id);
}

router.get('/', requireAuth, requireRole('admin', 'manager', 'resource'), async (req, res) => {
  let sql = `
    SELECT id, name, email, phone, role, initials, avatar_color, job_title, team, department, ta_rate, availability, daily_wage,
           kyc_identity, kyc_bank, kyc_consent, kyc_status, wage_balance, claims_this_month,
           engagement_type, payment_locked, retained_balance, COALESCE(hidden_in_attendance, 0) AS hidden_in_attendance
    FROM users
    WHERE role IN ('resource', 'manager', 'admin')
  `;
  const params = [];
  if (req.user.role === 'resource') {
    sql += ` AND id = ?`;
    params.push(req.user.id);
  }
  sql += ` ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, name`;
  const people = (await db.prepare(sql).all(...params)).map(mapPerson);
  const month = validMonth(req.query.month);
  if (month) {
    const rates = await loadAllRateRows();
    const byUser = {};
    for (const r of rates || []) {
      const uid = String(r.user_id);
      (byUser[uid] ||= []).push(r);
    }
    for (const p of people) {
      if (p.role !== 'resource') continue;
      const picked = pickRate(byUser[String(p.id)] || [], month, p.dailyWage, p.taRate);
      p.dailyWage = picked.dailyWage;
      p.taRate = picked.taRate;
      p.wageMonth = month;
    }
  }
  res.json({ people, departments: DEPTS, month: month || null });
});

router.post('/', requireAuth, requireRole('admin'), async (req, res) => {
  const { name, email, password, role, jobTitle, team, dailyWage, phone } = req.body || {};
  if (!name || !password) {
    return res.status(400).json({ error: 'Name and password are required' });
  }
  const safeRole = role === 'manager' ? 'manager' : 'resource';
  const initials = name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  let phoneNorm = null;
  if (phone != null && String(phone).trim() !== '') {
    const { normalizeIndianMobile } = require('../lib/combirds-sms');
    const n = normalizeIndianMobile(phone);
    if (!n.ok) return res.status(400).json({ error: 'Phone must be a valid 10-digit Indian mobile' });
    phoneNorm = n.number;
    const taken = await db.prepare('SELECT id FROM users WHERE phone = ?').get(phoneNorm);
    if (taken) return res.status(409).json({ error: 'That phone is already on another account' });
  }
  if (safeRole === 'manager' && !phoneNorm) {
    return res.status(400).json({ error: 'Manager needs a 10-digit mobile for login' });
  }
  const emailVal = String(email || '').trim().toLowerCase() || (phoneNorm ? `mgr.${phoneNorm}@deepkamal.in` : null);
  if (!emailVal) return res.status(400).json({ error: 'Email or phone is required' });
  try {
    const result = await db.prepare(`
      INSERT INTO users (email, password_hash, name, role, initials, job_title, team, daily_wage, phone)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      emailVal,
      bcrypt.hashSync(password, 10),
      name.trim(),
      safeRole,
      initials,
      jobTitle || (safeRole === 'manager' ? 'Manager' : null),
      team || (safeRole === 'manager' ? 'Operations' : null),
      dailyWage || 0,
      phoneNorm
    );
    const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ person: mapPerson(user) });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'An account with this email or phone already exists' });
    }
    throw err;
  }
});

router.patch('/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Person not found' });
  if (user.role === 'admin') return res.status(403).json({ error: 'Owner account cannot be changed here' });
  const { name, phone, password, role, jobTitle } = req.body || {};
  let nextRole = user.role;
  if (role === 'manager' || role === 'resource') nextRole = role;
  if (nextRole === 'admin') return res.status(400).json({ error: 'Cannot assign owner role' });
  let phoneNorm = user.phone;
  if (phone != null) {
    if (String(phone).trim() === '') phoneNorm = null;
    else {
      const { normalizeIndianMobile } = require('../lib/combirds-sms');
      const n = normalizeIndianMobile(phone);
      if (!n.ok) return res.status(400).json({ error: 'Phone must be a valid 10-digit Indian mobile' });
      const taken = await db.prepare('SELECT id FROM users WHERE phone = ? AND id != ?').get(n.number, user.id);
      if (taken) return res.status(409).json({ error: 'That phone is already on another account' });
      phoneNorm = n.number;
    }
  }
  if (nextRole === 'manager' && !phoneNorm) {
    return res.status(400).json({ error: 'Manager needs a 10-digit mobile for login' });
  }
  const nextName = name != null && String(name).trim() ? String(name).trim() : user.name;
  const initials = nextName.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  const hash = password ? bcrypt.hashSync(String(password), 10) : user.password_hash;
  await db
    .prepare(
      `UPDATE users SET
         name = ?,
         phone = ?,
         role = ?,
         initials = ?,
         job_title = COALESCE(?, job_title),
         password_hash = ?,
         team = CASE WHEN ? = 'manager' THEN COALESCE(team, 'Operations') ELSE team END
       WHERE id = ?`
    )
    .run(
      nextName,
      phoneNorm,
      nextRole,
      initials,
      jobTitle || (nextRole === 'manager' ? 'Manager' : null),
      hash,
      nextRole,
      user.id
    );
  const row = await db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  res.json({ ok: true, person: mapPerson(row) });
});

router.patch('/:id/kyc', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const { identity, bank, consent, status } = req.body || {};
  const user = await db.prepare('SELECT id FROM users WHERE id = ? AND role = ?').get(req.params.id, 'resource');
  if (!user) return res.status(404).json({ error: 'Resource not found' });
  await db.prepare(`
    UPDATE users SET
      kyc_identity = COALESCE(?, kyc_identity),
      kyc_bank = COALESCE(?, kyc_bank),
      kyc_consent = COALESCE(?, kyc_consent),
      kyc_status = COALESCE(?, kyc_status)
    WHERE id = ?
  `).run(identity || null, bank || null, consent || null, status || null, user.id);
  res.json({ ok: true });
});

router.patch('/:id/payroll', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const user = await db.prepare(`SELECT * FROM users WHERE id = ? AND role = 'resource'`).get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Partner not found' });
  const { dailyWage, taRate, department, jobTitle, month } = req.body || {};
  const dept =
    department && DEPTS.includes(department) ? department : department === '' ? null : user.department;
  try {
    if ((dailyWage != null && dailyWage !== '') || (taRate != null && taRate !== '')) {
      await setMonthWage(user.id, month, { dailyWage, taRate });
    }
  } catch (err) {
    return res.status(err.code === 'PAYROLL_SCHEMA_MISSING' ? 503 : 400).json({ error: err.message || 'Could not save month wage' });
  }
  await db
    .prepare(
      `UPDATE users SET
         department = COALESCE(?, department),
         job_title = COALESCE(?, job_title),
         team = COALESCE(?, team)
       WHERE id = ?`
    )
    .run(dept, jobTitle || null, dept, user.id);
  const row = await db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  res.json({ ok: true, person: mapPerson(row) });
});

router.get('/:id/documents', requireAuth, async (req, res) => {
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!canManagePerson(req, user)) return res.status(403).json({ error: 'Not allowed' });
  const docs = (
    await db
      .prepare(
        `SELECT id, user_id, kind, file_name, mime, created_at, uploaded_by,
                CASE WHEN data IS NULL OR data = '' THEN 0 ELSE 1 END AS has_data
         FROM partner_documents WHERE user_id = ? ORDER BY id DESC`
      )
      .all(user.id)
  ).map((d) => ({
    id: d.id,
    kind: d.kind,
    fileName: d.file_name,
    mime: d.mime,
    createdAt: d.created_at,
    hasData: Boolean(Number(d.has_data))
  }));
  res.json({ documents: docs });
});

async function sendPartnerDocument(req, res, doc) {
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(doc.user_id);
  if (!canManagePerson(req, user)) return res.status(403).json({ error: 'Not allowed' });
  res.json({
    document: {
      id: doc.id,
      userId: doc.user_id,
      kind: doc.kind,
      fileName: doc.file_name,
      mime: doc.mime,
      data: doc.data,
      createdAt: doc.created_at
    }
  });
}

router.get('/document/:docId', requireAuth, async (req, res) => {
  const doc = await db.prepare(`SELECT * FROM partner_documents WHERE id = ?`).get(req.params.docId);
  return sendPartnerDocument(req, res, doc);
});

router.get('/:id/documents/:docId', requireAuth, async (req, res) => {
  const doc = await db
    .prepare(`SELECT * FROM partner_documents WHERE id = ? AND user_id = ?`)
    .get(req.params.docId, req.params.id);
  return sendPartnerDocument(req, res, doc);
});

router.post('/:id/documents', requireAuth, async (req, res) => {
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!canManagePerson(req, user)) return res.status(403).json({ error: 'Not allowed' });
  if (!['admin', 'manager', 'resource'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Not allowed' });
  }
  const { kind, fileName, mime, data, status } = req.body || {};
  const k = String(kind || 'other').toLowerCase();
  if (!['photo', 'aadhaar', 'pan', 'bank', 'other'].includes(k)) {
    return res.status(400).json({ error: 'kind must be photo, aadhaar, pan, bank or other' });
  }
  if (!data || String(data).length < 20) return res.status(400).json({ error: 'File data is required' });
  if (String(data).length > 3_500_000) return res.status(400).json({ error: 'File too large (max ~2.5 MB)' });
  const result = await db
    .prepare(
      `INSERT INTO partner_documents (user_id, kind, file_name, mime, data, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(user.id, k, fileName || `${k}.jpg`, mime || 'image/jpeg', String(data), req.user.id);
  if (status || k === 'aadhaar' || k === 'pan' || k === 'bank' || k === 'photo') {
    const nextStatus = status || 'Submitted';
    const identity = k === 'aadhaar' || k === 'pan' ? 'Uploaded' : null;
    const bank = k === 'bank' ? 'Uploaded' : null;
    await db
      .prepare(
        `UPDATE users SET
           kyc_status = COALESCE(?, kyc_status),
           kyc_identity = COALESCE(?, kyc_identity),
           kyc_bank = COALESCE(?, kyc_bank)
         WHERE id = ?`
      )
      .run(nextStatus, identity, bank, user.id);
  }
  res.status(201).json({ ok: true, id: result.lastInsertRowid });
});

router.delete('/:id/documents/:docId', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  await db.prepare(`DELETE FROM partner_documents WHERE id = ? AND user_id = ?`).run(req.params.docId, req.params.id);
  res.json({ ok: true });
});

/** Superadmin: engagement type + payment lock toward partner */
router.patch('/:id/ops', requireAuth, requireRole('admin'), async (req, res) => {
  const user = await db.prepare(`SELECT * FROM users WHERE id = ? AND role = 'resource'`).get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Partner not found' });
  const { engagementType, paymentLocked, dailyWage, phone } = req.body || {};
  const eng =
    engagementType === 'contract' || engagementType === 'daily_wage' ? engagementType : user.engagement_type || 'daily_wage';
  const locked = paymentLocked === undefined ? user.payment_locked : paymentLocked ? 1 : 0;
  let phoneNorm = null;
  if (phone != null && String(phone).trim() !== '') {
    const { normalizeIndianMobile } = require('../lib/combirds-sms');
    const n = normalizeIndianMobile(phone);
    if (!n.ok) return res.status(400).json({ error: 'Phone must be a valid 10-digit Indian mobile' });
    phoneNorm = n.number;
  }
  if (dailyWage != null && dailyWage !== '') {
    try {
      await setMonthWage(user.id, req.body?.month, { dailyWage });
    } catch (err) {
      return res.status(400).json({ error: err.message || 'Could not save month wage' });
    }
  }
  await db
    .prepare(
      `UPDATE users SET
         engagement_type = ?,
         payment_locked = ?,
         phone = COALESCE(?, phone)
       WHERE id = ?`
    )
    .run(eng, locked, phoneNorm, user.id);
  const row = await db.prepare('SELECT daily_wage FROM users WHERE id = ?').get(user.id);
  res.json({
    ok: true,
    engagementType: eng,
    paymentLocked: Boolean(locked),
    dailyWage: Number(row?.daily_wage != null ? row.daily_wage : user.daily_wage)
  });
});

module.exports = router;
