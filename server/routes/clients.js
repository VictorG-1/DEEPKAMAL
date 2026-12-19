const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { photosForClient, photoCountForClient, resolveSiteWorkId, insertPhoto, sanitizePhotoData } = require('../lib/work-photos');
const { visitsGroupedByClient, summarizeVisits } = require('../lib/attendance-visits');

const router = express.Router();

async function mapClient(c, visitBundle = null) {
  const openTickets = (await db
    .prepare(`SELECT COUNT(*) AS c FROM tickets WHERE client_id = ? AND status NOT IN ('Resolved','Closed')`)
    .get(c.id)).c;
  const quoteCount = (await db.prepare(`SELECT COUNT(*) AS c FROM quotations WHERE client_id = ?`).get(c.id)).c;
  const sites = await db.prepare('SELECT * FROM sites WHERE client_id = ?').all(c.id);
  const visitInfo = summarizeVisits(visitBundle);
  return {
    id: c.id,
    name: c.name,
    location: c.location,
    address: c.address,
    phone: c.phone,
    email: c.email,
    gstin: c.gstin,
    contactPerson: c.contact_person,
    sitesCount: c.sites_count,
    openTickets,
    quoteCount,
    photoCount: await photoCountForClient(c.id),
    amcStatus: c.amc_status,
    amcExpires: c.amc_expires,
    referralCode: c.referral_code,
    billingMode: c.billing_mode || 'standard',
    visitCount: visitInfo.visitCount,
    peopleOnSite: visitInfo.peopleOnSite,
    peopleTotals: visitInfo.peopleTotals,
    totalHajiri: visitInfo.totalHajiri,
    lastVisitDate: visitInfo.lastVisitDate,
    visits: visitInfo.visits,
    sites: sites.map((s) => ({
      id: s.id,
      name: s.name,
      address: s.address,
      city: s.city,
      plannedMaterial: s.planned_material,
      usedMaterial: s.used_material,
      utilisation: s.planned_material ? Math.round((s.used_material / s.planned_material) * 100) : 0
    }))
  };
}

router.get('/', requireAuth, async (req, res) => {
  let clients;
  if (req.user.role === 'customer') {
    const user = await db.prepare('SELECT client_id FROM users WHERE id = ?').get(req.user.id);
    clients = await db.prepare('SELECT * FROM clients WHERE id = ?').all(user.client_id);
  } else {
    clients = await db.prepare('SELECT * FROM clients ORDER BY name').all();
  }
  const grouped = await visitsGroupedByClient(clients);
  res.json({ clients: await Promise.all(clients.map((c) => mapClient(c, grouped[c.id] || []))) });
});

function cell(row, aliases) {
  const map = {};
  Object.keys(row || {}).forEach((k) => {
    map[String(k).toLowerCase().replace(/[^a-z0-9]/g, '')] = row[k];
  });
  for (const a of aliases) {
    const v = map[String(a).toLowerCase().replace(/[^a-z0-9]/g, '')];
    if (v != null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

async function createClientRecord(body) {
  const name = String(body.name || '').trim();
  if (!name) throw Object.assign(new Error('Client name is required'), { status: 400 });
  const mode = body.billingMode === 'running_account' ? 'running_account' : 'standard';
  const result = await db
    .prepare(
      `INSERT INTO clients (name, location, sites_count, amc_status, referral_code, phone, email, gstin, address, contact_person, billing_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      name,
      body.location || null,
      body.sitesCount || 1,
      body.amcStatus || 'Active AMC',
      name.replace(/\s+/g, '').slice(0, 8).toUpperCase() + '250',
      body.phone || null,
      body.email || null,
      body.gstin || null,
      body.address || body.location || null,
      body.contactPerson || null,
      mode
    );
  const clientId = result.lastInsertRowid;
  await db.prepare(`INSERT INTO sites (client_id, name, address, city) VALUES (?, ?, ?, ?)`).run(
    clientId,
    body.siteName || 'Main site',
    body.address || body.location || null,
    body.location || null
  );
  return mapClient(await db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId));
}

router.post('/import', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!rows.length) return res.status(400).json({ error: 'No rows to import' });
  const created = [];
  const updated = [];
  const skipped = [];
  for (const raw of rows) {
    const name = cell(raw, ['name', 'client', 'company', 'party', 'clientname']);
    if (!name) {
      skipped.push({ reason: 'missing name', row: raw });
      continue;
    }
    const phone = cell(raw, ['phone', 'mobile', 'contact', 'mobileno']);
    const gstin = cell(raw, ['gstin', 'gst', 'gstno']);
    const email = cell(raw, ['email', 'mail']);
    const location = cell(raw, ['city', 'location', 'place', 'placeofsupply']);
    const address = cell(raw, ['address', 'siteaddress', 'billingaddress']);
    const contactPerson = cell(raw, ['contactperson', 'person', 'contactname']);
    const siteName = cell(raw, ['site', 'sitename']) || 'Main site';
    const billingRaw = cell(raw, ['billingmode', 'billing', 'mode']).toLowerCase();
    const billingMode = /ra|running/.test(billingRaw) ? 'running_account' : 'standard';

    let existing = null;
    if (phone) existing = await db.prepare('SELECT * FROM clients WHERE phone = ?').get(phone);
    if (!existing && gstin) existing = await db.prepare('SELECT * FROM clients WHERE gstin = ?').get(gstin);
    if (!existing) {
      existing = await db
        .prepare('SELECT * FROM clients WHERE LOWER(name) = LOWER(?) AND COALESCE(location, \'\') = COALESCE(?, \'\')')
        .get(name, location || '');
    }

    if (existing) {
      await db
        .prepare(
          `UPDATE clients SET
            phone = COALESCE(?, phone),
            email = COALESCE(?, email),
            gstin = COALESCE(?, gstin),
            address = COALESCE(?, address),
            contact_person = COALESCE(?, contact_person),
            location = COALESCE(?, location)
           WHERE id = ?`
        )
        .run(
          phone || null,
          email || null,
          gstin || null,
          address || null,
          contactPerson || null,
          location || null,
          existing.id
        );
      updated.push(await mapClient(await db.prepare('SELECT * FROM clients WHERE id = ?').get(existing.id)));
    } else {
      created.push(
        await createClientRecord({
          name,
          phone,
          email,
          gstin,
          location,
          address,
          contactPerson,
          siteName,
          billingMode
        })
      );
    }
  }
  res.json({
    ok: true,
    created: created.length,
    updated: updated.length,
    skipped: skipped.length,
    clients: [...created, ...updated]
  });
});

router.get('/:id/gallery', requireAuth, requireRole('admin', 'manager', 'resource'), async (req, res) => {
  const client = await db.prepare('SELECT * FROM clients WHERE id = ?').get(req.params.id);
  if (!client) return res.status(404).json({ error: 'Client not found' });
  const photos = await photosForClient(client.id, { includeData: true });
  res.json({ client: { id: client.id, name: client.name }, photos });
});

router.post('/:id/gallery', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const client = await db.prepare('SELECT * FROM clients WHERE id = ?').get(req.params.id);
  if (!client) return res.status(404).json({ error: 'Client not found' });
  let photoData;
  try {
    photoData = sanitizePhotoData(req.body?.photoData);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  if (!photoData) return res.status(400).json({ error: 'Photo is required' });
  const siteWorkId = await resolveSiteWorkId({ clientId: client.id });
  await insertPhoto({
    siteWorkId,
    userId: req.user.id,
    notes: req.body?.notes || `Site photo · ${client.name}`,
    photoData,
    capturedAt: new Date().toISOString()
  });
  const photos = await photosForClient(client.id, { includeData: true });
  res.status(201).json({ ok: true, photos });
});

router.get('/:id', requireAuth, async (req, res) => {
  const client = await db.prepare('SELECT * FROM clients WHERE id = ?').get(req.params.id);
  if (!client) return res.status(404).json({ error: 'Client not found' });
  res.json({ client: await mapClient(client) });
});

router.post('/', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const client = await createClientRecord(req.body || {});
    res.status(201).json({ client });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to add client' });
  }
});

router.patch('/:id', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const client = await db.prepare('SELECT * FROM clients WHERE id = ?').get(req.params.id);
  if (!client) return res.status(404).json({ error: 'Client not found' });
  const b = req.body || {};
  const billingMode =
    b.billingMode === 'running_account'
      ? 'running_account'
      : b.billingMode === 'standard'
        ? 'standard'
        : null;
  await db.prepare(
    `UPDATE clients SET
      name = COALESCE(?, name),
      location = COALESCE(?, location),
      address = COALESCE(?, address),
      phone = COALESCE(?, phone),
      email = COALESCE(?, email),
      gstin = COALESCE(?, gstin),
      contact_person = COALESCE(?, contact_person),
      amc_status = COALESCE(?, amc_status),
      sites_count = COALESCE(?, sites_count),
      billing_mode = COALESCE(?, billing_mode)
     WHERE id = ?`
  ).run(
    b.name || null,
    b.location || null,
    b.address || null,
    b.phone || null,
    b.email || null,
    b.gstin || null,
    b.contactPerson || null,
    b.amcStatus || null,
    b.sitesCount != null ? Number(b.sitesCount) : null,
    billingMode,
    client.id
  );
  res.json({ client: await mapClient(await db.prepare('SELECT * FROM clients WHERE id = ?').get(client.id)) });
});

router.get('/:id/sites', requireAuth, async (req, res) => {
  const sites = await db.prepare('SELECT * FROM sites WHERE client_id = ?').all(req.params.id);
  res.json({ sites });
});

module.exports = router;
