const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const DEFAULT_PAYMENT =
  '40% advance against PO / accepted quotation · 40% on material delivery at site · 20% on completion & handover';
const DEFAULT_DELIVERY =
  'Materials supplied as per site progress · Installation schedule agreed after kickoff · Lead time 7–14 working days for stocked items';
const DEFAULT_WARRANTY =
  '12 months on workmanship from handover · Manufacturer warranty on bought-out items · Free service call for defects attributable to installation';
const DEFAULT_EXCLUSIONS =
  'Civil cutting / chasing / scaffolding unless listed · Statutory fees & third-party inspection charges · Extra work beyond approved BOQ · Power / water at site by client';
const DEFAULT_NOTES =
  'Rates are indicative and valid for the period stated · Quantities as per site survey / BOQ · GST extra as applicable unless stated inclusive · Any price variation in copper / steel may be revised with mutual consent';

function hsnFor(category, fallback) {
  if (fallback) return fallback;
  const c = String(category || '');
  if (/Wire|Cable/i.test(c)) return '8544';
  if (/Conduit Pipe/i.test(c)) return '3917';
  if (/Conduit Fitting/i.test(c)) return '3917';
  if (/Fire & Water Pipe|Pipe Fitting/i.test(c)) return '7306';
  if (/Switchgear|Distribution|Switch/i.test(c)) return '8536';
  if (/Lighting/i.test(c)) return '9405';
  if (/Fire Alarm|Fire Fighting|Extinguisher/i.test(c)) return '8424';
  if (/Cable Management|Earthing|Hardware/i.test(c)) return '8536';
  if (/Labour/i.test(c)) return '998719';
  return '8536';
}

async function nextQuoteCode() {
  const rows = await db.prepare(`SELECT code FROM quotations ORDER BY id DESC LIMIT 200`).all();
  let max = 1048;
  for (const row of rows || []) {
    const m = String(row.code || '').match(/^Q-(\d+)$/i);
    if (!m) continue;
    const n = parseInt(m[1], 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `Q-${max + 1}`;
}

function daysFromNow(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

const select = `
  SELECT q.*, c.name AS client_name, c.location AS client_location, c.phone AS client_phone,
         c.email AS client_email, c.gstin AS client_gstin_master, c.address AS client_address,
         c.contact_person AS client_contact, s.name AS site_name, s.address AS site_addr
  FROM quotations q
  LEFT JOIN clients c ON c.id = q.client_id
  LEFT JOIN sites s ON s.id = q.site_id
`;

async function getItems(quotationId) {
  return (await db
    .prepare(
      `SELECT qi.*, m.sku AS mat_sku, m.category AS mat_category, m.hsn AS mat_hsn
       FROM quotation_items qi
       LEFT JOIN materials m ON m.id = qi.material_id
       WHERE qi.quotation_id = ?
       ORDER BY qi.sort_order, qi.id`
    )
    .all(quotationId))
    .map((i) => ({
      id: i.id,
      materialId: i.material_id,
      sku: i.sku || i.mat_sku,
      category: i.category || i.mat_category,
      hsn: i.hsn || i.mat_hsn,
      description: i.description,
      specs: i.specs,
      unit: i.unit,
      qty: i.qty,
      rate: i.rate,
      gstPct: i.gst_pct ?? 18,
      discountPct: Number(i.discount_pct || 0),
      taxAmount: i.tax_amount || 0,
      amount: i.amount
    }));
}

function mapRevItem(i) {
  return {
    id: i.id,
    materialId: i.material_id,
    sku: i.sku,
    category: i.category,
    hsn: i.hsn,
    description: i.description,
    specs: i.specs,
    unit: i.unit,
    qty: i.qty,
    rate: i.rate,
    gstPct: i.gst_pct ?? 18,
    discountPct: Number(i.discount_pct || 0),
    taxAmount: i.tax_amount || 0,
    amount: i.amount,
    revisionNo: i.revision_no
  };
}

let revisionTableReady = false;
async function ensureRevisionTable() {
  if (revisionTableReady) return;
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS quotation_revision_items (
        id BIGSERIAL PRIMARY KEY,
        quotation_id BIGINT NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
        revision_no INTEGER NOT NULL,
        material_id BIGINT,
        description TEXT,
        unit TEXT,
        qty DOUBLE PRECISION,
        rate DOUBLE PRECISION,
        amount DOUBLE PRECISION,
        sort_order INTEGER,
        sku TEXT,
        category TEXT,
        hsn TEXT,
        gst_pct DOUBLE PRECISION,
        tax_amount DOUBLE PRECISION,
        specs TEXT,
        discount_pct DOUBLE PRECISION DEFAULT 0,
        note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await db.exec(
      `CREATE INDEX IF NOT EXISTS idx_quote_rev_items ON quotation_revision_items (quotation_id, revision_no)`
    );
    revisionTableReady = true;
  } catch (_) {
    /* local role may lack CREATE; snapshot is best-effort */
  }
}

async function snapshotQuoteRevision(quotationId, revisionNo, note) {
  await ensureRevisionTable();
  const exists = await db
    .prepare(
      `SELECT id FROM quotation_revision_items WHERE quotation_id = ? AND revision_no = ? LIMIT 1`
    )
    .get(quotationId, revisionNo);
  if (exists) return;
  const items = await getItems(quotationId);
  const ins = db.prepare(`
    INSERT INTO quotation_revision_items (
      quotation_id, revision_no, material_id, description, unit, qty, rate, amount, sort_order,
      sku, category, hsn, gst_pct, tax_amount, specs, discount_pct, note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let n = 0;
  for (const line of items) {
    await ins.run(
      quotationId,
      revisionNo,
      line.materialId || null,
      line.description,
      line.unit,
      line.qty,
      line.rate,
      line.amount,
      n++,
      line.sku || null,
      line.category || null,
      line.hsn || null,
      line.gstPct,
      line.taxAmount,
      line.specs || null,
      line.discountPct || 0,
      note || null
    );
  }
}

async function listPreviousRevisionItems(quotationId, currentRevision) {
  const row = await db
    .prepare(
      `SELECT MAX(revision_no) AS m FROM quotation_revision_items
       WHERE quotation_id = ? AND revision_no < ?`
    )
    .get(quotationId, Number(currentRevision) || 1);
  const prevNo = Number(row?.m);
  if (!prevNo) return { revisionNo: null, items: [] };
  const items = await db
    .prepare(
      `SELECT * FROM quotation_revision_items
       WHERE quotation_id = ? AND revision_no = ?
       ORDER BY sort_order, id`
    )
    .all(quotationId, prevNo);
  return { revisionNo: prevNo, items: (items || []).map(mapRevItem) };
}

function moneyInr(n) {
  return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

async function mapQuote(q, withItems = false) {
  const items = withItems ? await getItems(q.id) : undefined;
  const base = {
    id: q.id,
    code: q.code,
    revision: q.revision || 1,
    clientId: q.client_id,
    siteId: q.site_id,
    client: q.client_name
      ? `${q.client_name}${q.site_name ? ' · ' + q.site_name : q.client_location ? ' · ' + q.client_location : ''}`
      : '—',
    clientName: q.client_name,
    clientLocation: q.client_location,
    clientPhone: q.contact_phone || q.client_phone,
    clientEmail: q.contact_email || q.client_email,
    clientGstin: q.client_gstin || q.client_gstin_master,
    clientAddress: q.site_address || q.site_addr || q.client_address,
    title: q.title || q.scope,
    scope: q.scope,
    contactName: q.contact_name || q.client_contact,
    contactPhone: q.contact_phone || q.client_phone,
    contactEmail: q.contact_email || q.client_email,
    siteAddress: q.site_address || q.site_addr || q.client_address,
    quoteDate: q.quote_date,
    validUntil: q.valid_until,
    paymentTerms: q.payment_terms,
    deliveryTerms: q.delivery_terms,
    warrantyTerms: q.warranty_terms,
    notes: q.notes,
    exclusions: q.exclusions,
    discountPct: q.discount_pct || 0,
    discountAmount: q.discount_amount || 0,
    subtotal: q.subtotal != null ? q.subtotal : q.amount,
    taxAmount: q.tax_amount || 0,
    roundOff: q.round_off || 0,
    amount: q.amount,
    firstPayment: q.first_payment || 0,
    amountPaid: q.amount_paid || 0,
    balance: Math.round(Math.max(0, Number(q.amount || 0) - Number(q.amount_paid || 0)) * 100) / 100,
    ticketId: q.ticket_id || null,
    convertedAt: q.converted_at || null,
    gstMode: q.gst_mode || 'exclusive',
    pricingMode: q.pricing_mode || 'with_material',
    drawingNotes: q.drawing_notes || null,
    placeOfSupply: q.place_of_supply,
    companyGstin: q.company_gstin,
    status: q.status,
    revisionNote: q.revision_note || null,
    revisionBy: q.revision_by || null,
    preparedBy: q.prepared_by_name,
    createdAt: q.created_at,
    updatedAt: q.updated_at,
    itemCount: (await db.prepare(`SELECT COUNT(*) AS c FROM quotation_items WHERE quotation_id = ?`).get(q.id)).c
  };
  if (withItems) {
    base.items = items;
    base.totals = summarize(items, base);
    base.files = await listQuoteFiles(q.id);
    base.rooms = await listQuoteRooms(q.id);
    try {
      const prev = await listPreviousRevisionItems(q.id, base.revision);
      base.previousRevision = prev.revisionNo;
      base.previousItems = prev.items;
    } catch (_) {
      base.previousRevision = null;
      base.previousItems = [];
    }
  } else {
    base.fileCount = (
      await db.prepare(`SELECT COUNT(*) AS c FROM quotation_files WHERE quotation_id = ?`).get(q.id)
    )?.c || 0;
    base.roomCount = (
      await db.prepare(`SELECT COUNT(*) AS c FROM quotation_rooms WHERE quotation_id = ?`).get(q.id)
    )?.c || 0;
  }
  return base;
}

const FILE_KINDS = ['original', 'revised', 'supporting', 'autocad'];
const PRICING_MODES = ['with_material', 'without_material', 'point_wise'];
const MAX_QUOTE_FILE_CHARS = 5_500_000; // ~4MB payload

function mapQuoteFile(row, { includeData = false } = {}) {
  if (!row) return null;
  const out = {
    id: row.id,
    quotationId: row.quotation_id,
    kind: row.kind || 'supporting',
    revisionNo: row.revision_no || 1,
    fileName: row.file_name,
    mimeType: row.mime_type || 'application/octet-stream',
    notes: row.notes || null,
    uploadedBy: row.uploaded_by || null,
    uploaderName: row.uploader_name || null,
    createdAt: row.created_at,
    sizeChars: row.file_data ? String(row.file_data).length : Number(row.size_chars || 0)
  };
  if (includeData) out.fileData = row.file_data;
  return out;
}

async function listQuoteFiles(quotationId) {
  try {
    const rows = await db
      .prepare(
        `SELECT f.id, f.quotation_id, f.kind, f.revision_no, f.file_name, f.mime_type, f.notes,
                f.uploaded_by, f.created_at, LENGTH(f.file_data) AS size_chars, u.name AS uploader_name
         FROM quotation_files f
         LEFT JOIN users u ON u.id = f.uploaded_by
         WHERE f.quotation_id = ?
         ORDER BY
           CASE f.kind WHEN 'autocad' THEN 0 WHEN 'revised' THEN 1 WHEN 'original' THEN 2 ELSE 3 END,
           f.revision_no DESC, f.id DESC`
      )
      .all(quotationId);
    return (rows || []).map((r) => mapQuoteFile(r, { includeData: false }));
  } catch (_) {
    return [];
  }
}

function mapQuoteRoom(row) {
  if (!row) return null;
  return {
    id: row.id,
    quotationId: row.quotation_id,
    roomName: row.room_name,
    pointType: row.point_type || 'Electrical point',
    pointCount: Number(row.point_count || 0),
    ratePerPoint: Number(row.rate_per_point || 0),
    amount: Number(row.amount || 0),
    notes: row.notes || null,
    sortOrder: row.sort_order || 0
  };
}

async function listQuoteRooms(quotationId) {
  try {
    const rows = await db
      .prepare(
        `SELECT * FROM quotation_rooms WHERE quotation_id = ? ORDER BY sort_order, id`
      )
      .all(quotationId);
    return (rows || []).map(mapQuoteRoom);
  } catch (_) {
    return [];
  }
}

function normalizeRooms(rawRooms = []) {
  if (!Array.isArray(rawRooms)) return [];
  return rawRooms
    .map((r, idx) => {
      const roomName = String(r.roomName || r.room_name || '').trim();
      if (!roomName) return null;
      const pointCount = Number(r.pointCount != null ? r.pointCount : r.point_count) || 0;
      const ratePerPoint = Number(r.ratePerPoint != null ? r.ratePerPoint : r.rate_per_point) || 0;
      if (!(pointCount > 0)) return null;
      return {
        roomName,
        pointType: String(r.pointType || r.point_type || 'Electrical point').trim() || 'Electrical point',
        pointCount,
        ratePerPoint,
        amount: Math.round(pointCount * ratePerPoint * 100) / 100,
        notes: r.notes ? String(r.notes).trim() : null,
        sortOrder: idx
      };
    })
    .filter(Boolean);
}

async function replaceQuoteRooms(quotationId, rooms) {
  await db.prepare(`DELETE FROM quotation_rooms WHERE quotation_id = ?`).run(quotationId);
  const ins = db.prepare(
    `INSERT INTO quotation_rooms (
       quotation_id, room_name, point_type, point_count, rate_per_point, amount, notes, sort_order
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const r of rooms) {
    await ins.run(
      quotationId,
      r.roomName,
      r.pointType,
      r.pointCount,
      r.ratePerPoint,
      r.amount,
      r.notes,
      r.sortOrder
    );
  }
}

async function assertCanAccessQuote(req, quote) {
  if (!quote) return { error: 'Quotation not found', status: 404 };
  if (req.user.role === 'customer') {
    const user = await db.prepare('SELECT client_id FROM users WHERE id = ?').get(req.user.id);
    if (quote.client_id !== user?.client_id) return { error: 'Not allowed', status: 403 };
  } else if (!['admin', 'manager'].includes(req.user.role)) {
    return { error: 'Not allowed', status: 403 };
  }
  return { ok: true };
}

function summarize(items, meta = {}) {
  const taxable = items.reduce((s, i) => s + Number(i.amount || 0), 0);
  const tax = items.reduce((s, i) => s + Number(i.taxAmount || 0), 0);
  const discountAmount = Number(meta.discountAmount || 0);
  const afterDiscount = Math.max(0, taxable - discountAmount);
  const taxAfter =
    meta.gstMode === 'inclusive'
      ? tax
      : items.reduce((s, i) => {
          const share = taxable ? Number(i.amount || 0) / taxable : 0;
          const lineAfter = Number(i.amount || 0) - discountAmount * share;
          return s + (lineAfter * Number(i.gstPct || 18)) / 100;
        }, 0);
  const raw = meta.gstMode === 'inclusive' ? afterDiscount : afterDiscount + taxAfter;
  const roundOff = Math.round(raw) - raw;
  const grand = Math.round(raw * 100) / 100;
  return {
    lineCount: items.length,
    taxable: Math.round(taxable * 100) / 100,
    discountAmount: Math.round(discountAmount * 100) / 100,
    taxAmount: Math.round(taxAfter * 100) / 100,
    roundOff: Math.round(roundOff * 100) / 100,
    grandTotal: grand,
    cgst: Math.round((taxAfter / 2) * 100) / 100,
    sgst: Math.round((taxAfter / 2) * 100) / 100
  };
}

function roomsToLines(rooms, gstPct = 18, gstMode = 'exclusive') {
  const gst = Number(gstPct) === 0 ? 0 : 18;
  return rooms.map((r, idx) => {
    const description = `${r.roomName} — ${r.pointType} × ${r.pointCount}`;
    const qty = Number(r.pointCount) || 0;
    const rate = Number(r.ratePerPoint) || 0;
    const amount = Math.round(qty * rate * 100) / 100;
    const taxAmount =
      gstMode === 'inclusive'
        ? Math.round(((amount * gst) / (100 + gst)) * 100) / 100
        : Math.round(((amount * gst) / 100) * 100) / 100;
    return {
      materialId: null,
      sku: null,
      category: 'Point-wise',
      hsn: '998719',
      description,
      specs: r.notes || `${r.pointCount} ${r.pointType}${r.pointCount === 1 ? '' : 's'} @ ₹${rate}/point`,
      unit: 'Pts',
      qty,
      rate,
      gstPct: gst,
      taxAmount,
      amount,
      sortOrder: idx
    };
  });
}

async function resolveLines(rawItems, gstMode = 'exclusive', { allowEmpty = false } = {}) {
  if (!Array.isArray(rawItems) || !rawItems.length) {
    if (allowEmpty) return [];
    throw Object.assign(new Error('Add at least one material / labour line'), { status: 400 });
  }
  return Promise.all(rawItems.map(async (item, idx) => {
    let material = null;
    if (item.materialId) {
      material = await db.prepare('SELECT * FROM materials WHERE id = ? AND active = 1').get(item.materialId);
      if (!material) throw Object.assign(new Error(`Material not found: ${item.materialId}`), { status: 400 });
    }
    const description = String(item.description || material?.name || '').trim();
    if (!description) throw Object.assign(new Error('Each line needs a description'), { status: 400 });
    const qty = Number(item.qty);
    const rate = material ? Number(material.rate || 0) : Number(item.rate != null ? item.rate : 0);
    if (!(qty > 0)) throw Object.assign(new Error('Quantity must be greater than 0'), { status: 400 });
    let gstPct = item.gstPct != null ? Number(item.gstPct) : Number(material?.gst_pct ?? 18);
    if (gstPct !== 0) gstPct = 18;
    let discountPct = Number(item.discountPct != null ? item.discountPct : 0) || 0;
    if (discountPct < 0) discountPct = 0;
    if (discountPct > 100) discountPct = 100;
    const gross = Math.round(qty * rate * 100) / 100;
    const amount = Math.round((gross * (100 - discountPct)) / 100 * 100) / 100;
    const taxAmount =
      gstMode === 'inclusive'
        ? Math.round(((amount * gstPct) / (100 + gstPct)) * 100) / 100
        : Math.round(((amount * gstPct) / 100) * 100) / 100;
    const category = item.category || material?.category || null;
    return {
      materialId: material?.id || null,
      sku: item.sku || material?.sku || null,
      category,
      hsn: item.hsn || material?.hsn || hsnFor(category),
      description,
      specs: item.specs || material?.description || null,
      unit: material?.unit || item.unit || 'Nos',
      qty,
      rate,
      discountPct,
      gstPct,
      taxAmount,
      amount,
      sortOrder: idx
    };
  }));
}

function computeTotals(lines, body = {}) {
  const discountPct = Number(body.discountPct) || 0;
  const taxable = lines.reduce((s, l) => s + l.amount, 0);
  const discountAmount =
    body.discountAmount != null && body.discountAmount !== ''
      ? Number(body.discountAmount)
      : Math.round(((taxable * discountPct) / 100) * 100) / 100;
  const gstMode = body.gstMode === 'inclusive' ? 'inclusive' : 'exclusive';
  const meta = { discountAmount, gstMode };
  const totals = summarize(
    lines.map((l) => ({ amount: l.amount, gstPct: l.gstPct, taxAmount: l.taxAmount })),
    meta
  );
  return { ...totals, discountPct, discountAmount, gstMode };
}

router.get('/', requireAuth, async (req, res) => {
  let rows;
  if (req.user.role === 'customer') {
    const user = await db.prepare('SELECT client_id FROM users WHERE id = ?').get(req.user.id);
    rows = await db.prepare(`${select} WHERE q.client_id = ? ORDER BY q.id DESC`).all(user?.client_id || -1);
  } else {
    rows = await db.prepare(`${select} ORDER BY q.id DESC`).all();
  }
  res.json({ quotations: await Promise.all(rows.map((q) => mapQuote(q, false))) });
});

router.get('/:id', requireAuth, async (req, res) => {
  const quote = await db.prepare(`${select} WHERE q.id = ?`).get(req.params.id);
  if (!quote) return res.status(404).json({ error: 'Quotation not found' });
  if (req.user.role === 'customer') {
    const user = await db.prepare('SELECT client_id FROM users WHERE id = ?').get(req.user.id);
    if (quote.client_id !== user?.client_id) return res.status(403).json({ error: 'Not allowed' });
  }
  res.json({ quotation: await mapQuote(quote, true) });
});

router.post('/', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const body = req.body || {};
    const { clientId, siteId, items } = body;
    if (!clientId) return res.status(400).json({ error: 'clientId is required' });
    const client = await db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId);
    if (!client) return res.status(400).json({ error: 'Client not found' });

    const pricingMode = PRICING_MODES.includes(body.pricingMode) ? body.pricingMode : 'with_material';
    const rooms = normalizeRooms(body.rooms || []);
    const gstMode = body.gstMode === 'inclusive' ? 'inclusive' : 'exclusive';
    const pointGst = body.pointGstPct != null ? Number(body.pointGstPct) : Number(body.defaultGstPct) || 18;

    let lines;
    if (pricingMode === 'point_wise') {
      if (!rooms.length) {
        return res.status(400).json({ error: 'Add at least one room with point count for point-wise quote' });
      }
      lines = roomsToLines(rooms, pointGst, gstMode);
    } else {
      lines = await resolveLines(items, gstMode);
    }
    const totals = computeTotals(lines, body);
    const modeLabel =
      pricingMode === 'point_wise'
        ? 'Point-wise'
        : pricingMode === 'without_material'
          ? 'Without material'
          : 'With material';
    const scopeText =
      body.scope ||
      body.title ||
      `${modeLabel} quotation · ${lines.length} line${lines.length === 1 ? '' : 's'}`;

    const insertQuote = db.prepare(`
      INSERT INTO quotations (
        code, client_id, site_id, scope, title, amount, first_payment, status, created_by,
        contact_name, contact_phone, contact_email, site_address, quote_date, valid_until,
        payment_terms, delivery_terms, warranty_terms, notes, exclusions,
        discount_pct, discount_amount, subtotal, tax_amount, round_off, gst_mode,
        place_of_supply, company_gstin, client_gstin, revision, prepared_by_name,
        pricing_mode, drawing_notes, updated_at
      ) VALUES (
        ?,?,?,?,?,?,?,?,?,
        ?,?,?,?,?,?,
        ?,?,?,?,?,
        ?,?,?,?,?,?,
        ?,?,?,?,?,
        ?,?, datetime('now')
      )
    `);
    const insertItem = db.prepare(`
      INSERT INTO quotation_items (
        quotation_id, material_id, description, unit, qty, rate, amount, sort_order,
        sku, category, hsn, gst_pct, tax_amount, specs, discount_pct
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const quoteId = await db.transaction(async () => {
      const code = await nextQuoteCode();
      const result = await insertQuote.run(
        code,
        clientId,
        siteId || null,
        scopeText,
        body.title || scopeText,
        totals.grandTotal,
        Number(body.firstPayment) || Math.round(totals.grandTotal * 0.4 * 100) / 100,
        body.status && ['Draft', 'Sent', 'Approved', 'Rejected'].includes(body.status) ? body.status : 'Sent',
        req.user.id,
        body.contactName || client.contact_person || null,
        body.contactPhone || client.phone || null,
        body.contactEmail || client.email || null,
        body.siteAddress || client.address || client.location || null,
        body.quoteDate || today(),
        body.validUntil || daysFromNow(30),
        body.paymentTerms || DEFAULT_PAYMENT,
        body.deliveryTerms || DEFAULT_DELIVERY,
        body.warrantyTerms || DEFAULT_WARRANTY,
        body.notes || DEFAULT_NOTES,
        body.exclusions || DEFAULT_EXCLUSIONS,
        totals.discountPct,
        totals.discountAmount,
        totals.taxable,
        totals.taxAmount,
        totals.roundOff,
        totals.gstMode,
        body.placeOfSupply || client.location || 'Maharashtra',
        body.companyGstin || '27AAAAA0000A1Z5',
        body.clientGstin || client.gstin || null,
        1,
        body.preparedBy || req.user.name,
        pricingMode,
        body.drawingNotes ? String(body.drawingNotes).trim().slice(0, 2000) : null
      );
      const id = result.lastInsertRowid;
      for (const line of lines) {
        await insertItem.run(
          id,
          line.materialId,
          line.description,
          line.unit,
          line.qty,
          line.rate,
          line.amount,
          line.sortOrder,
          line.sku,
          line.category,
          line.hsn,
          line.gstPct,
          line.taxAmount,
          line.specs,
          line.discountPct || 0
        );
      }
      if (pricingMode === 'point_wise') {
        await replaceQuoteRooms(id, rooms);
      }
      await db.prepare(`INSERT INTO activity_log (user_id, message, entity_type, entity_id) VALUES (?, ?, 'quotation', ?)`)
        .run(req.user.id, `${req.user.name} created detailed quotation ${code} (${moneyInr(totals.grandTotal)})`, id);
      return id;
    });

    const quote = await db.prepare(`${select} WHERE q.id = ?`).get(quoteId);
    try {
      const client = await db.prepare('SELECT * FROM clients WHERE id = ?').get(quote.client_id);
      const { notifyQuoteSent } = require('../lib/notify');
      await notifyQuoteSent(quote, client);
    } catch (_) {
      /* optional */
    }
    res.status(201).json({ quotation: await mapQuote(quote, true) });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to create quotation' });
  }
});

router.put('/:id', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const existing = await db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Quotation not found' });
    const body = req.body || {};
    const clientId = body.clientId || existing.client_id;
    const pricingMode = PRICING_MODES.includes(body.pricingMode)
      ? body.pricingMode
      : existing.pricing_mode || 'with_material';
    const rooms = normalizeRooms(body.rooms || []);
    const gstMode = body.gstMode || existing.gst_mode;
    const pointGst = body.pointGstPct != null ? Number(body.pointGstPct) : Number(body.defaultGstPct) || 18;

    let lines;
    if (pricingMode === 'point_wise') {
      if (!rooms.length) {
        return res.status(400).json({ error: 'Add at least one room with point count for point-wise quote' });
      }
      lines = roomsToLines(rooms, pointGst, gstMode === 'inclusive' ? 'inclusive' : 'exclusive');
    } else {
      lines = await resolveLines(
        body.items ||
          (await getItems(existing.id)).map((i) => ({
            materialId: i.materialId,
            description: i.description,
            unit: i.unit,
            qty: i.qty,
            rate: i.rate,
            gstPct: i.gstPct,
            discountPct: i.discountPct,
            hsn: i.hsn,
            specs: i.specs,
            sku: i.sku,
            category: i.category
          })),
        gstMode
      );
    }
    const totals = computeTotals(lines, {
      discountPct: body.discountPct != null ? body.discountPct : existing.discount_pct,
      discountAmount: body.discountAmount,
      gstMode
    });

    const nextRev = (existing.revision || 1) + 1;
    const revNote =
      body.revisionNote != null ? String(body.revisionNote).trim().slice(0, 2000) : existing.revision_note;
    const nextStatus = ['Draft', 'Sent', 'Approved', 'Rejected', 'Revision'].includes(body.status)
      ? body.status
      : 'Sent';

    await db.transaction(async () => {
      try {
        await snapshotQuoteRevision(existing.id, existing.revision || 1, revNote);
      } catch (err) {
        if (!String(err.message || '').includes('quotation_revision_items')) throw err;
      }
      await db.prepare(`
        UPDATE quotations SET
          client_id = ?, site_id = ?, scope = ?, title = ?, amount = ?, first_payment = ?,
          contact_name = ?, contact_phone = ?, contact_email = ?, site_address = ?,
          quote_date = ?, valid_until = ?, payment_terms = ?, delivery_terms = ?, warranty_terms = ?,
          notes = ?, exclusions = ?, discount_pct = ?, discount_amount = ?, subtotal = ?,
          tax_amount = ?, round_off = ?, gst_mode = ?, place_of_supply = ?, company_gstin = ?,
          client_gstin = ?, revision = ?, prepared_by_name = ?, pricing_mode = ?, drawing_notes = ?,
          revision_note = ?, revision_by = ?,
          updated_at = datetime('now'),
          status = COALESCE(?, status)
        WHERE id = ?
      `).run(
        clientId,
        body.siteId !== undefined ? body.siteId : existing.site_id,
        body.scope || body.title || existing.scope,
        body.title || existing.title || existing.scope,
        totals.grandTotal,
        body.firstPayment != null ? Number(body.firstPayment) : existing.first_payment,
        body.contactName ?? existing.contact_name,
        body.contactPhone ?? existing.contact_phone,
        body.contactEmail ?? existing.contact_email,
        body.siteAddress ?? existing.site_address,
        body.quoteDate || existing.quote_date,
        body.validUntil || existing.valid_until,
        body.paymentTerms || existing.payment_terms,
        body.deliveryTerms || existing.delivery_terms,
        body.warrantyTerms || existing.warranty_terms,
        body.notes || existing.notes,
        body.exclusions || existing.exclusions,
        totals.discountPct,
        totals.discountAmount,
        totals.taxable,
        totals.taxAmount,
        totals.roundOff,
        totals.gstMode,
        body.placeOfSupply || existing.place_of_supply,
        body.companyGstin || existing.company_gstin,
        body.clientGstin || existing.client_gstin,
        nextRev,
        body.preparedBy || existing.prepared_by_name,
        pricingMode,
        body.drawingNotes !== undefined
          ? body.drawingNotes
            ? String(body.drawingNotes).trim().slice(0, 2000)
            : null
          : existing.drawing_notes,
        revNote || null,
        req.user.name || null,
        nextStatus,
        existing.id
      );
      await db.prepare('DELETE FROM quotation_items WHERE quotation_id = ?').run(existing.id);
      const insertItem = db.prepare(`
        INSERT INTO quotation_items (
          quotation_id, material_id, description, unit, qty, rate, amount, sort_order,
          sku, category, hsn, gst_pct, tax_amount, specs, discount_pct
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const line of lines) {
        await insertItem.run(
          existing.id,
          line.materialId,
          line.description,
          line.unit,
          line.qty,
          line.rate,
          line.amount,
          line.sortOrder,
          line.sku,
          line.category,
          line.hsn,
          line.gstPct,
          line.taxAmount,
          line.specs,
          line.discountPct || 0
        );
      }
      if (pricingMode === 'point_wise') {
        await replaceQuoteRooms(existing.id, rooms);
      } else {
        await db.prepare(`DELETE FROM quotation_rooms WHERE quotation_id = ?`).run(existing.id);
      }
    });

    const quote = await db.prepare(`${select} WHERE q.id = ?`).get(existing.id);
    res.json({ quotation: await mapQuote(quote, true) });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to update quotation' });
  }
});

router.patch('/:id', requireAuth, requireRole('admin', 'manager', 'customer'), async (req, res) => {
  try {
    const quote = await db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id);
    if (!quote) return res.status(404).json({ error: 'Quotation not found' });

    if (req.user.role === 'customer') {
      const user = await db.prepare('SELECT client_id FROM users WHERE id = ?').get(req.user.id);
      if (quote.client_id !== user?.client_id) return res.status(403).json({ error: 'Not allowed' });
    }

    const { status, convert, revisionNote } = req.body || {};
    if (!status || !['Draft', 'Sent', 'Approved', 'Rejected', 'Revision'].includes(status)) {
      return res.status(400).json({ error: 'Valid status is required' });
    }
    if (req.user.role === 'customer' && !['Approved', 'Rejected', 'Revision'].includes(status)) {
      return res.status(403).json({ error: 'Customers can approve, reject, or send a revision note' });
    }
    if (status === 'Revision' && req.user.role !== 'customer') {
      return res.status(403).json({
        error: 'Only the customer sends a revision note. Owner or manager revises the BOQ.'
      });
    }

    const note = revisionNote != null ? String(revisionNote).trim().slice(0, 2000) : null;
    await db
      .prepare(
        `UPDATE quotations SET
           status = ?,
           revision_note = COALESCE(?, revision_note),
           revision_by = COALESCE(?, revision_by),
           updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        status,
        status === 'Revision' ? note || 'Revision requested' : note,
        status === 'Revision' ? req.user.name : null,
        quote.id
      );
    await db.prepare(`INSERT INTO activity_log (user_id, message, entity_type, entity_id) VALUES (?, ?, 'quotation', ?)`)
      .run(
        req.user.id,
        `${req.user.name} marked ${quote.code} as ${status}${status === 'Revision' && note ? ` · ${note}` : ''}`,
        quote.id
      );

    let conversion = null;
    if (status === 'Approved' && convert !== false) {
      const { convertQuotationToJob } = require('../lib/quote-convert');
      conversion = await convertQuotationToJob(quote.id, req.user);
    }

    const updated = await db.prepare(`${select} WHERE q.id = ?`).get(quote.id);
    res.json({ quotation: await mapQuote(updated, true), conversion });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.post('/:id/convert', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    await db.prepare(`UPDATE quotations SET status = 'Approved', updated_at = datetime('now') WHERE id = ? AND status != 'Approved'`).run(
      req.params.id
    );
    const { convertQuotationToJob } = require('../lib/quote-convert');
    const conversion = await convertQuotationToJob(Number(req.params.id), req.user);
    const updated = await db.prepare(`${select} WHERE q.id = ?`).get(req.params.id);
    res.json({ quotation: await mapQuote(updated, true), conversion });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.get('/:id/files', requireAuth, async (req, res) => {
  const quote = await db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id);
  const access = await assertCanAccessQuote(req, quote);
  if (!access.ok) return res.status(access.status).json({ error: access.error });
  res.json({ files: await listQuoteFiles(quote.id), revision: quote.revision || 1 });
});

router.get('/:id/files/:fileId', requireAuth, async (req, res) => {
  const quote = await db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id);
  const access = await assertCanAccessQuote(req, quote);
  if (!access.ok) return res.status(access.status).json({ error: access.error });
  const row = await db
    .prepare(
      `SELECT f.*, u.name AS uploader_name FROM quotation_files f
       LEFT JOIN users u ON u.id = f.uploaded_by
       WHERE f.id = ? AND f.quotation_id = ?`
    )
    .get(req.params.fileId, quote.id);
  if (!row) return res.status(404).json({ error: 'File not found' });
  res.json({ file: mapQuoteFile(row, { includeData: true }) });
});

router.post('/:id/files', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const quote = await db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id);
    if (!quote) return res.status(404).json({ error: 'Quotation not found' });

    const { kind, fileName, mimeType, fileData, notes } = req.body || {};
    const fileKind = FILE_KINDS.includes(kind) ? kind : 'supporting';
    const name = String(fileName || '').trim().slice(0, 180);
    if (!name) return res.status(400).json({ error: 'File name is required' });
    const data = String(fileData || '').trim();
    if (!data.startsWith('data:')) {
      return res.status(400).json({ error: 'Upload a file as a data URL' });
    }
    if (data.length > MAX_QUOTE_FILE_CHARS) {
      return res.status(400).json({ error: 'File too large — keep under ~4 MB' });
    }
    const mime = String(mimeType || '').trim() || data.slice(5, data.indexOf(';')) || 'application/octet-stream';
    const lowerName = name.toLowerCase();
    const isCadExt = /\.(dwg|dxf|dwf)$/i.test(lowerName);
    const isCadMime =
      /^(application\/(acad|x-acad|x-autocad|dwg|dxf|octet-stream|pdf)|image\/)/i.test(mime) ||
      /^image\//i.test(mime) ||
      /pdf/i.test(mime);
    const allowed =
      fileKind === 'autocad'
        ? isCadExt || isCadMime || /^(application\/pdf|image\/|application\/octet-stream)/i.test(mime)
        : /^(application\/pdf|image\/|application\/msword|application\/vnd\.openxmlformats)/i.test(mime) ||
          /^data:(application\/pdf|image\/)/i.test(data);
    if (!allowed) {
      return res
        .status(400)
        .json({
          error:
            fileKind === 'autocad'
              ? 'Upload DWG / DXF / PDF / image for AutoCAD drawings'
              : 'Only PDF, Word, or image uploads are allowed'
        });
    }

    let revisionNo = Number(quote.revision || 1);
    if (fileKind === 'revised') {
      revisionNo = revisionNo + 1;
      await db
        .prepare(`UPDATE quotations SET revision = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
        .run(revisionNo, quote.id);
    } else if (fileKind === 'original') {
      revisionNo = Math.max(1, revisionNo);
    }

    const ins = await db
      .prepare(
        `INSERT INTO quotation_files (
           quotation_id, kind, revision_no, file_name, mime_type, file_data, notes, uploaded_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        quote.id,
        fileKind,
        revisionNo,
        name,
        mime,
        data,
        notes ? String(notes).trim().slice(0, 500) : null,
        req.user.id
      );

    try {
      await db
        .prepare(`INSERT INTO activity_log (user_id, message, entity_type, entity_id) VALUES (?, ?, 'quotation', ?)`)
        .run(req.user.id, `${req.user.name} uploaded ${fileKind} file on ${quote.code} (rev ${revisionNo})`, quote.id);
    } catch (_) {
      /* best-effort */
    }

    const row = await db
      .prepare(
        `SELECT f.*, u.name AS uploader_name FROM quotation_files f
         LEFT JOIN users u ON u.id = f.uploaded_by WHERE f.id = ?`
      )
      .get(ins.lastInsertRowid);

    const updated = await db.prepare(`${select} WHERE q.id = ?`).get(quote.id);
    res.status(201).json({
      file: mapQuoteFile(row, { includeData: false }),
      quotation: await mapQuote(updated, true)
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Upload failed' });
  }
});

router.delete('/:id/files/:fileId', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const quote = await db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id);
  if (!quote) return res.status(404).json({ error: 'Quotation not found' });
  const existing = await db
    .prepare(`SELECT id FROM quotation_files WHERE id = ? AND quotation_id = ?`)
    .get(req.params.fileId, quote.id);
  if (!existing) return res.status(404).json({ error: 'File not found' });
  await db.prepare(`DELETE FROM quotation_files WHERE id = ?`).run(existing.id);
  res.json({ ok: true, files: await listQuoteFiles(quote.id) });
});

module.exports = router;
module.exports.DEFAULT_PAYMENT = DEFAULT_PAYMENT;
module.exports.DEFAULT_DELIVERY = DEFAULT_DELIVERY;
module.exports.DEFAULT_WARRANTY = DEFAULT_WARRANTY;
module.exports.DEFAULT_EXCLUSIONS = DEFAULT_EXCLUSIONS;
module.exports.DEFAULT_NOTES = DEFAULT_NOTES;
