const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

async function nextNoteCode(noteType) {
  const prefix = noteType === 'debit' ? 'DN' : 'CN';
  const rows = await db
    .prepare(`SELECT code FROM account_notes WHERE code LIKE ? ORDER BY id DESC LIMIT 80`)
    .all(`${prefix}-%`);
  let max = 1000;
  for (const row of rows || []) {
    const m = String(row.code || '').match(new RegExp(`^${prefix}-(\\d+)$`, 'i'));
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return `${prefix}-${max + 1}`;
}

function mapNote(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    noteType: row.note_type,
    partyType: row.party_type,
    partyId: row.party_id,
    partyName: row.party_name || null,
    invoiceId: row.invoice_id || null,
    invoiceCode: row.invoice_code || null,
    poId: row.po_id || null,
    poCode: row.po_code || null,
    noteDate: row.note_date,
    amount: Number(row.amount || 0),
    gstPct: Number(row.gst_pct || 0),
    taxAmount: Number(row.tax_amount || 0),
    total: Math.round((Number(row.amount || 0) + Number(row.tax_amount || 0)) * 100) / 100,
    reason: row.reason || null,
    createdAt: row.created_at
  };
}

router.get('/', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const partyType = req.query.partyType;
  const partyId = req.query.partyId ? Number(req.query.partyId) : null;
  let sql = `
    SELECT n.*,
      CASE WHEN n.party_type = 'client' THEN c.name ELSE v.name END AS party_name,
      i.code AS invoice_code,
      p.code AS po_code
    FROM account_notes n
    LEFT JOIN clients c ON n.party_type = 'client' AND c.id = n.party_id
    LEFT JOIN vendors v ON n.party_type = 'vendor' AND v.id = n.party_id
    LEFT JOIN invoices i ON i.id = n.invoice_id
    LEFT JOIN purchase_orders p ON p.id = n.po_id
    WHERE 1=1
  `;
  const params = [];
  if (partyType === 'client' || partyType === 'vendor') {
    sql += ` AND n.party_type = ?`;
    params.push(partyType);
  }
  if (partyId) {
    sql += ` AND n.party_id = ?`;
    params.push(partyId);
  }
  sql += ` ORDER BY n.id DESC LIMIT 200`;
  const rows = await db.prepare(sql).all(...params);
  res.json({ notes: (rows || []).map(mapNote) });
});

router.post('/', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const body = req.body || {};
    const noteType = body.noteType === 'debit' ? 'debit' : 'credit';
    const partyType = body.partyType === 'vendor' ? 'vendor' : 'client';
    const partyId = Number(body.partyId);
    const amount = Math.abs(Number(body.amount) || 0);
    if (!partyId || !(amount > 0)) {
      return res.status(400).json({ error: 'partyId and amount required' });
    }
    if (partyType === 'client') {
      const c = await db.prepare('SELECT id FROM clients WHERE id = ?').get(partyId);
      if (!c) return res.status(400).json({ error: 'Client not found' });
    } else {
      const v = await db.prepare('SELECT id FROM vendors WHERE id = ?').get(partyId);
      if (!v) return res.status(400).json({ error: 'Vendor not found' });
    }
    let gstPct = Number(body.gstPct);
    if (![0, 18].includes(gstPct)) gstPct = 0;
    const taxAmount = Math.round(((amount * gstPct) / 100) * 100) / 100;
    const code = await nextNoteCode(noteType);
    const noteDate = body.noteDate || new Date().toISOString().slice(0, 10);
    const result = await db
      .prepare(
        `INSERT INTO account_notes (
           code, note_type, party_type, party_id, invoice_id, po_id,
           note_date, amount, gst_pct, tax_amount, reason, created_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        code,
        noteType,
        partyType,
        partyId,
        body.invoiceId || null,
        body.poId || null,
        noteDate,
        amount,
        gstPct,
        taxAmount,
        body.reason ? String(body.reason).trim().slice(0, 500) : null,
        req.user.id
      );

    // Mirror client credit notes onto invoices table for AR continuity
    if (partyType === 'client' && noteType === 'credit' && body.invoiceId) {
      try {
        const inv = await db.prepare('SELECT * FROM invoices WHERE id = ?').get(body.invoiceId);
        if (inv) {
          const invCode = code;
          const today = noteDate;
          const signed = -Math.abs(amount + taxAmount);
          await db
            .prepare(
              `INSERT INTO invoices (
                 code, client_id, quotation_id, invoice_date, due_date, subtotal, tax_amount,
                 amount, amount_paid, status, notes, created_by, invoice_kind
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'CreditNote', ?, ?, 'credit')`
            )
            .run(
              invCode,
              inv.client_id,
              inv.quotation_id,
              today,
              today,
              -Math.abs(amount),
              -Math.abs(taxAmount),
              signed,
              `Credit note against ${inv.code}`,
              req.user.id
            );
        }
      } catch (_) {
        /* optional mirror */
      }
    }

    const row = await db
      .prepare(
        `SELECT n.*,
          CASE WHEN n.party_type = 'client' THEN c.name ELSE v.name END AS party_name,
          i.code AS invoice_code, p.code AS po_code
         FROM account_notes n
         LEFT JOIN clients c ON n.party_type = 'client' AND c.id = n.party_id
         LEFT JOIN vendors v ON n.party_type = 'vendor' AND v.id = n.party_id
         LEFT JOIN invoices i ON i.id = n.invoice_id
         LEFT JOIN purchase_orders p ON p.id = n.po_id
         WHERE n.id = ?`
      )
      .get(result.lastInsertRowid);
    res.status(201).json({ note: mapNote(row) });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Could not create note' });
  }
});

module.exports = router;
