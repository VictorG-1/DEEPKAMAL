const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { issueOtp, verifyOtp } = require('../lib/otp');
const { normalizeIndianMobile } = require('../lib/combirds-sms');

const router = express.Router();

const CATEGORIES = ['Service', 'Billing', 'Partner conduct', 'Delay', 'Quality', 'Safety', 'Other'];
const PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'];
const STATUSES = ['Open', 'In progress', 'Resolved', 'Closed'];
const MAX_PHOTO_CHARS = 1_800_000; // ~1.3MB base64 JPEG after client compress

function ymd(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = String(v);
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : s.slice(0, 10);
}

function mapComplaint(row, { includePhoto = false } = {}) {
  if (!row) return null;
  const out = {
    id: row.id,
    code: row.code,
    customerUserId: row.customer_user_id,
    customerName: row.customer_name || null,
    customerPhone: row.customer_phone || null,
    clientId: row.client_id,
    clientName: row.client_name || null,
    issueDate: ymd(row.issue_date),
    orderId: row.order_id,
    ticketCode: row.ticket_code,
    category: row.category,
    subject: row.subject,
    details: row.details,
    priority: row.priority,
    status: row.status,
    resolutionNotes: row.resolution_notes,
    assignedUserId: row.assigned_user_id,
    latitude: row.latitude != null ? Number(row.latitude) : null,
    longitude: row.longitude != null ? Number(row.longitude) : null,
    locationAccuracy: row.location_accuracy != null ? Number(row.location_accuracy) : null,
    locationLabel: row.location_label || null,
    hasPhoto: Boolean(row.photo_data),
    closeVerifiedAt: row.close_verified_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    closedAt: row.closed_at
  };
  if (includePhoto) out.photoData = row.photo_data || null;
  return out;
}

function maskTarget(target) {
  const t = String(target || '');
  if (t.includes('@')) {
    const [u, d] = t.split('@');
    return `${u.slice(0, 2)}***@${d}`;
  }
  if (t.length > 4) return `***${t.slice(-4)}`;
  return '***';
}

function sanitizePhotoData(raw) {
  if (raw == null || raw === '') return null;
  const s = String(raw).trim();
  if (!s.startsWith('data:image/')) {
    throw new Error('Photo must be an image data URL');
  }
  if (s.length > MAX_PHOTO_CHARS) {
    throw new Error('Photo is too large — retake with lower quality');
  }
  return s;
}

function parseCoord(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function nextComplaintCode() {
  const row = await db.prepare(`SELECT COALESCE(MAX(id), 0) AS m FROM complaints`).get();
  const last = await db.prepare(`SELECT code FROM complaints ORDER BY id DESC LIMIT 1`).get();
  let n = Number(row?.m || 0) + 1;
  const m = String(last?.code || '').match(/(\d+)\s*$/);
  if (m) n = Math.max(n, Number(m[1]) + 1);
  return `CMP-${String(n).padStart(4, '0')}`;
}

const COMPLAINT_SELECT = `SELECT c.*, u.name AS customer_name, u.phone AS customer_phone, cl.name AS client_name
       FROM complaints c
       LEFT JOIN users u ON u.id = c.customer_user_id
       LEFT JOIN clients cl ON cl.id = c.client_id`;

async function loadComplaint(id) {
  return db.prepare(`${COMPLAINT_SELECT} WHERE c.id = ?`).get(id);
}

async function customerOtpTarget(complaint) {
  const user = complaint.customer_user_id
    ? await db.prepare(`SELECT id, phone, email FROM users WHERE id = ?`).get(complaint.customer_user_id)
    : null;
  if (user?.phone) {
    const n = normalizeIndianMobile(user.phone);
    if (n.ok) return { target: n.number, channel: 'sms' };
  }
  if (complaint.client_id) {
    const client = await db.prepare(`SELECT phone, email FROM clients WHERE id = ?`).get(complaint.client_id);
    if (client?.phone) {
      const n = normalizeIndianMobile(client.phone);
      if (n.ok) return { target: n.number, channel: 'sms' };
    }
    if (client?.email) return { target: client.email, channel: 'email' };
  }
  if (user?.email) return { target: user.email, channel: 'email' };
  return null;
}

router.get('/meta', requireAuth, (_req, res) => {
  res.json({ categories: CATEGORIES, priorities: PRIORITIES, statuses: STATUSES });
});

/** Customer: own complaints. Ops: all. */
router.get('/', requireAuth, async (req, res) => {
  const role = req.user.role;
  let rows;
  if (role === 'customer') {
    rows = await db
      .prepare(
        `${COMPLAINT_SELECT}
         WHERE c.customer_user_id = ?
         ORDER BY COALESCE(c.issue_date, c.created_at) DESC, c.id DESC
         LIMIT 200`
      )
      .all(req.user.id);
  } else if (role === 'admin' || role === 'manager') {
    rows = await db
      .prepare(
        `${COMPLAINT_SELECT}
         ORDER BY
           CASE c.status WHEN 'Open' THEN 0 WHEN 'In progress' THEN 1 WHEN 'Resolved' THEN 2 ELSE 3 END,
           COALESCE(c.issue_date, c.created_at) DESC,
           c.id DESC
         LIMIT 300`
      )
      .all();
  } else {
    return res.status(403).json({ error: 'Not allowed' });
  }
  res.json({ complaints: (rows || []).map((r) => mapComplaint(r, { includePhoto: false })) });
});

router.get('/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const row = await loadComplaint(id);
  if (!row) return res.status(404).json({ error: 'Complaint not found' });
  if (req.user.role === 'customer' && Number(row.customer_user_id) !== Number(req.user.id)) {
    return res.status(403).json({ error: 'Not allowed' });
  }
  if (req.user.role !== 'customer' && req.user.role !== 'admin' && req.user.role !== 'manager') {
    return res.status(403).json({ error: 'Not allowed' });
  }
  res.json({ complaint: mapComplaint(row, { includePhoto: true }) });
});

router.post('/', requireAuth, async (req, res) => {
  if (req.user.role !== 'customer' && req.user.role !== 'admin' && req.user.role !== 'manager') {
    return res.status(403).json({ error: 'Not allowed' });
  }

  const {
    category,
    subject,
    details,
    priority,
    orderId,
    ticketCode,
    latitude,
    longitude,
    locationAccuracy,
    locationLabel,
    photoData,
    clientId: bodyClientId,
    issueDate
  } = req.body || {};
  const sub = String(subject || '').trim();
  if (!sub) return res.status(400).json({ error: 'Subject is required' });

  const cat = CATEGORIES.includes(category) ? category : 'Other';
  const pri = PRIORITIES.includes(priority) ? priority : 'Normal';
  const lat = parseCoord(latitude);
  const lng = parseCoord(longitude);
  if ((lat == null) !== (lng == null)) {
    return res.status(400).json({ error: 'Pin both latitude and longitude, or leave location empty' });
  }
  if (req.user.role === 'customer' && (lat == null || lng == null)) {
    return res.status(400).json({ error: 'Pin your location before filing the complaint' });
  }

  let photo;
  try {
    photo = sanitizePhotoData(photoData);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  if (req.user.role === 'customer' && !photo) {
    return res.status(400).json({ error: 'Capture a photo for the complaint' });
  }

  let customerUserId = null;
  let clientId = null;

  if (req.user.role === 'customer') {
    const me = await db.prepare(`SELECT id, client_id FROM users WHERE id = ?`).get(req.user.id);
    clientId = me?.client_id || null;
    customerUserId = me?.id || req.user.id;
  } else if (req.body?.customerUserId) {
    customerUserId = Number(req.body.customerUserId);
    const u = await db.prepare(`SELECT id, client_id FROM users WHERE id = ? AND role = 'customer'`).get(customerUserId);
    if (!u) return res.status(400).json({ error: 'Customer not found' });
    clientId = u.client_id;
  }
  if (bodyClientId) {
    const cl = await db.prepare(`SELECT id FROM clients WHERE id = ?`).get(Number(bodyClientId));
    if (!cl) return res.status(400).json({ error: 'Client not found' });
    clientId = cl.id;
  }
  if ((req.user.role === 'admin' || req.user.role === 'manager') && !clientId) {
    return res.status(400).json({ error: 'Select a client for this complaint' });
  }
  const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const issue =
    issueDate && /^\d{4}-\d{2}-\d{2}$/.test(String(issueDate).slice(0, 10))
      ? String(issueDate).slice(0, 10)
      : todayIst;

  const orderIdVal = orderId === '' || orderId == null ? null : Number(orderId);
  const ticketVal = ticketCode ? String(ticketCode).trim() : null;
  const acc = parseCoord(locationAccuracy);
  const label = locationLabel ? String(locationLabel).trim().slice(0, 200) : null;

  try {
    let code = await nextComplaintCode();
    let ins;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        ins = await db
          .prepare(
            `INSERT INTO complaints (
               code, customer_user_id, client_id, order_id, ticket_code,
               category, subject, details, priority, status,
               latitude, longitude, location_accuracy, location_label, photo_data, issue_date
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?, ?, ?, ?, ?)`
          )
          .run(
            code,
            customerUserId,
            clientId,
            Number.isFinite(orderIdVal) ? orderIdVal : null,
            ticketVal,
            cat,
            sub,
            details ? String(details).trim() : null,
            pri,
            lat,
            lng,
            acc,
            label,
            photo,
            issue
          );
        break;
      } catch (err) {
        if (String(err.message || '').includes('UNIQUE') || String(err.message || '').includes('unique')) {
          code = `CMP-${String(Date.now()).slice(-6)}`;
          continue;
        }
        throw err;
      }
    }
    if (!ins) return res.status(409).json({ error: 'Could not create complaint code. Try again.' });

    try {
      await db
        .prepare(
          `INSERT INTO activity_log (user_id, message, entity_type, entity_id) VALUES (?, ?, 'complaint', ?)`
        )
        .run(req.user.id, `Complaint filed · ${code} · ${sub}`, ins.lastInsertRowid);
    } catch (_) {
      /* activity log is best-effort */
    }

    const row = await loadComplaint(ins.lastInsertRowid);
    res.status(201).json({ complaint: mapComplaint(row, { includePhoto: true }) });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Could not file complaint' });
  }
});

/** Owner/manager: SMS OTP to customer before closing complaint */
router.post('/:id/request-close-otp', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const id = Number(req.params.id);
  const existing = await loadComplaint(id);
  if (!existing) return res.status(404).json({ error: 'Complaint not found' });
  if (existing.status === 'Closed') {
    return res.status(400).json({ error: 'Complaint is already closed' });
  }

  const dest = await customerOtpTarget(existing);
  if (!dest || dest.channel !== 'sms') {
    return res.status(400).json({ error: 'Customer has no mobile number for close OTP' });
  }

  try {
    const issued = await issueOtp({
      purpose: 'complaint_close',
      target: dest.target,
      channel: 'sms',
      userId: req.user.id,
      entityType: 'complaint',
      entityId: existing.id,
      subject: `Close complaint · ${existing.code}`,
      bodyPrefix: `OTP to close complaint ${existing.code} is`
    });
    return res.json({
      ok: true,
      requiresOtp: true,
      purpose: 'complaint_close',
      targetMasked: maskTarget(dest.target),
      channel: dest.channel,
      expiresAt: issued.expiresAt,
      smsStatus: issued.smsStatus || issued.delivery?.status || null,
      ...(issued.devCode ? { devCode: issued.devCode } : {})
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Could not send close OTP' });
  }
});

router.patch('/:id', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.prepare(`SELECT * FROM complaints WHERE id = ?`).get(id);
  if (!existing) return res.status(404).json({ error: 'Complaint not found' });

  const { status, priority, resolutionNotes, assignedUserId, otp } = req.body || {};
  const nextStatus = status && STATUSES.includes(status) ? status : existing.status;
  const nextPriority = priority && PRIORITIES.includes(priority) ? priority : existing.priority;
  const notes =
    resolutionNotes !== undefined ? String(resolutionNotes || '').trim() || null : existing.resolution_notes;
  const assignee =
    assignedUserId !== undefined ? (assignedUserId ? Number(assignedUserId) : null) : existing.assigned_user_id;

  let closeVerifiedAt = existing.close_verified_at || null;
  if (nextStatus === 'Closed' && existing.status !== 'Closed') {
    const code = String(otp || '').trim();
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({
        error: 'Closing requires the 6-digit OTP sent to the customer',
        needsCloseOtp: true
      });
    }
    const dest = await customerOtpTarget(existing);
    if (!dest || dest.channel !== 'sms') {
      return res.status(400).json({ error: 'Customer has no mobile number for close OTP' });
    }
    const check = await verifyOtp({
      purpose: 'complaint_close',
      target: dest.target,
      code,
      entityType: 'complaint',
      entityId: existing.id
    });
    if (!check.ok) return res.status(401).json({ error: check.error || 'Invalid close OTP', needsCloseOtp: true });
    closeVerifiedAt = new Date().toISOString();
  }

  const closedAt =
    nextStatus === 'Closed' || nextStatus === 'Resolved'
      ? existing.closed_at || new Date().toISOString()
      : null;

  await db
    .prepare(
      `UPDATE complaints SET
         status = ?, priority = ?, resolution_notes = ?, assigned_user_id = ?,
         closed_at = ?, close_verified_at = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    )
    .run(nextStatus, nextPriority, notes, assignee, closedAt, closeVerifiedAt, id);

  try {
    await db
      .prepare(
        `INSERT INTO activity_log (user_id, message, entity_type, entity_id) VALUES (?, ?, 'complaint', ?)`
      )
      .run(req.user.id, `Complaint ${existing.code} → ${nextStatus}`, id);
  } catch (_) {
    /* best-effort */
  }

  const row = await loadComplaint(id);
  res.json({ complaint: mapComplaint(row, { includePhoto: false }) });
});

module.exports = router;
