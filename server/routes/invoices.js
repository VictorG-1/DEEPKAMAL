const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { queueNotification } = require('../lib/notify');
const { fmtDate } = require('../lib/dates');

const router = express.Router();

async function nextInvoiceCode(prefix = 'INV') {
  const rows = await db
    .prepare(`SELECT code FROM invoices WHERE code LIKE ? ORDER BY id DESC LIMIT 100`)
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

async function mapInvoice(inv, withItems = false) {
  if (!inv) return null;
  const balance = Math.round(Math.max(0, Number(inv.amount) - Number(inv.amount_paid || 0)) * 100) / 100;
  const base = {
    id: inv.id,
    code: inv.code,
    clientId: inv.client_id,
    client: inv.client_name || inv.client || '—',
    quotationId: inv.quotation_id,
    quotationCode: inv.quotation_code || null,
    orderId: inv.order_id,
    invoiceDate: inv.invoice_date,
    dueDate: inv.due_date,
    subtotal: inv.subtotal,
    taxAmount: inv.tax_amount,
    amount: inv.amount,
    amountPaid: inv.amount_paid || 0,
    balance,
    status: inv.status,
    notes: inv.notes,
    invoiceKind: inv.invoice_kind || 'tax',
    milestoneLabel: inv.milestone_label || null,
    milestonePct: inv.milestone_pct != null ? Number(inv.milestone_pct) : null,
    certifiedAmount: inv.certified_amount != null ? Number(inv.certified_amount) : null,
    previousBilled: Number(inv.previous_billed || 0),
    raNumber: inv.ra_number != null ? Number(inv.ra_number) : null,
    siteDetails: inv.site_details || null,
    discountPct: Number(inv.discount_pct || 0),
    discountAmount: Number(inv.discount_amount || 0),
    createdAt: inv.created_at,
    agingDays: inv.due_date
      ? Math.max(0, Math.floor((Date.now() - new Date(inv.due_date).getTime()) / 86400000))
      : 0
  };
  if (withItems) {
    base.items = (
      await db.prepare(`SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order, id`).all(inv.id)
    ).map((i) => ({
      id: i.id,
      description: i.description,
      hsn: i.hsn,
      qty: i.qty,
      unit: i.unit,
      rate: i.rate,
      gstPct: i.gst_pct,
      taxAmount: i.tax_amount,
      amount: i.amount
    }));
  }
  return base;
}

const select = `
  SELECT i.*, c.name AS client_name, q.code AS quotation_code
  FROM invoices i
  LEFT JOIN clients c ON c.id = i.client_id
  LEFT JOIN quotations q ON q.id = i.quotation_id
`;

router.get('/', requireAuth, async (req, res) => {
  let rows;
  if (req.user.role === 'customer') {
    const user = await db.prepare('SELECT client_id FROM users WHERE id = ?').get(req.user.id);
    rows = await db.prepare(`${select} WHERE i.client_id = ? ORDER BY i.id DESC`).all(user?.client_id || -1);
  } else {
    rows = await db.prepare(`${select} ORDER BY i.id DESC`).all();
  }
  const invoices = (await Promise.all(rows.map((r) => mapInvoice(r)))).filter(Boolean);
  const receivables = invoices
    .filter((i) => ['Unpaid', 'Partial'].includes(i.status))
    .reduce((s, i) => s + i.balance, 0);
  res.json({ invoices, receivables: Math.round(receivables * 100) / 100 });
});

router.get('/:id', requireAuth, async (req, res) => {
  const inv = await db.prepare(`${select} WHERE i.id = ?`).get(req.params.id);
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  res.json({ invoice: await mapInvoice(inv, true) });
});

router.post('/from-quotation/:quoteId', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const quoteId = Number(req.params.quoteId);
    if (!Number.isFinite(quoteId)) return res.status(400).json({ error: 'Invalid quotation id' });

    const quote = await db.prepare('SELECT * FROM quotations WHERE id = ?').get(quoteId);
    if (!quote) return res.status(404).json({ error: 'Quotation not found' });
    if (!quote.client_id) {
      return res.status(400).json({ error: 'Quotation has no client — cannot create invoice' });
    }

    const items = await db.prepare('SELECT * FROM quotation_items WHERE quotation_id = ? ORDER BY sort_order, id').all(quote.id);
    if (!items.length) {
      return res.status(400).json({ error: 'Quotation has no line items — add BOQ lines before invoicing' });
    }

    const body = req.body || {};
    const isRa = body.ra === true || body.invoiceKind === 'ra' || body.milestonePct != null || body.certifiedAmount != null;

    const existingFull = await db
      .prepare(
        `SELECT id, code FROM invoices
         WHERE quotation_id = ? AND status != 'CreditNote'
           AND COALESCE(invoice_kind, 'tax') = 'tax'
         ORDER BY id DESC LIMIT 1`
      )
      .get(quote.id);
    if (existingFull && !isRa && !body.force) {
      const inv = await db.prepare(`${select} WHERE i.id = ?`).get(existingFull.id);
      return res.status(409).json({
        error: `Invoice ${existingFull.code} already exists for this quotation. Use Running Account bill, or force.`,
        invoice: await mapInvoice(inv, true),
        alreadyExists: true
      });
    }

    const quoteTotal = Number(quote.amount || 0);
    const prevAgg = await db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS billed, COALESCE(MAX(ra_number), 0) AS max_ra
         FROM invoices
         WHERE quotation_id = ? AND status != 'CreditNote' AND COALESCE(invoice_kind,'tax') IN ('tax','ra')`
      )
      .get(quote.id);
    const previousBilled = Number(prevAgg?.billed || 0);
    const nextRa = Number(prevAgg?.max_ra || 0) + 1;

    let certifiedAmount = quoteTotal;
    let milestonePct = null;
    let milestoneLabel = null;
    let invoiceKind = 'tax';
    let raNumber = null;

    if (isRa) {
      invoiceKind = 'ra';
      raNumber = nextRa;
      milestoneLabel = body.milestoneLabel || `RA Bill ${nextRa}`;
      if (body.certifiedAmount != null && body.certifiedAmount !== '') {
        certifiedAmount = Number(body.certifiedAmount);
      } else if (body.milestonePct != null && body.milestonePct !== '') {
        milestonePct = Number(body.milestonePct);
        certifiedAmount = Math.round(quoteTotal * milestonePct * 0.01 * 100) / 100;
      } else {
        milestonePct = 100;
        certifiedAmount = quoteTotal;
      }
    }

    const thisBillGross = isRa
      ? Math.max(0, Math.round((certifiedAmount - previousBilled) * 100) / 100)
      : quoteTotal;
    if (!(thisBillGross > 0) && isRa) {
      return res.status(400).json({ error: 'Nothing left to bill on this running account' });
    }

    const ratio = quoteTotal > 0 ? thisBillGross / quoteTotal : 1;
    const code = await nextInvoiceCode(isRa ? 'RA' : 'INV');
    const today = new Date().toISOString().slice(0, 10);
    const due = new Date();
    due.setDate(due.getDate() + 15);
    const dueDate = due.toISOString().slice(0, 10);

    const subtotal = Math.round((Number(quote.subtotal != null ? quote.subtotal : quote.amount) || 0) * ratio * 100) / 100;
    const taxAmount = Math.round((Number(quote.tax_amount || 0) * ratio) * 100) / 100;
    const amount = Math.round(thisBillGross * 100) / 100;
    const amountPaid = isRa ? 0 : Number(quote.amount_paid || 0);
    const status =
      amountPaid >= amount && amount > 0 ? 'Paid' : amountPaid > 0 ? 'Partial' : 'Unpaid';
    const quoteLabel = String(quote.code || '').startsWith('Q-') ? quote.code : `Quotation #${quote.id}`;
    const notes = [
      isRa ? `Running Account ${milestoneLabel} from ${quoteLabel}` : `Tax invoice from ${quoteLabel}`,
      milestonePct != null ? `${milestonePct}% certified` : null,
      isRa ? `Prev billed ₹${previousBilled.toLocaleString('en-IN')} · This bill ₹${amount.toLocaleString('en-IN')}` : null,
      quote.gst_mode ? `GST ${quote.gst_mode}` : null
    ]
      .filter(Boolean)
      .join(' · ');

    const id = await db.transaction(async () => {
      const siteDetails =
        body.siteDetails ||
        quote.site_address ||
        quote.title ||
        null;
      const discountPct = Number(body.discountPct != null ? body.discountPct : quote.discount_pct || 0);
      const discountAmount = Number(
        body.discountAmount != null ? body.discountAmount : quote.discount_amount || 0
      );

      const result = await db
        .prepare(
          `INSERT INTO invoices (
             code, client_id, quotation_id, invoice_date, due_date, subtotal, tax_amount, amount, amount_paid,
             status, notes, created_by, invoice_kind, milestone_label, milestone_pct, certified_amount,
             previous_billed, ra_number, site_details, discount_pct, discount_amount
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          quote.client_id,
          quote.id,
          today,
          dueDate,
          subtotal,
          taxAmount,
          amount,
          amountPaid,
          status,
          notes,
          req.user.id,
          invoiceKind,
          milestoneLabel,
          milestonePct,
          isRa ? certifiedAmount : null,
          isRa ? previousBilled : 0,
          raNumber,
          siteDetails,
          discountPct,
          discountAmount
        );
      const invId = result.lastInsertRowid;
      if (!invId) throw Object.assign(new Error('Invoice insert failed'), { status: 500 });

      const ins = db.prepare(
        `INSERT INTO invoice_items (invoice_id, description, hsn, qty, unit, rate, gst_pct, tax_amount, amount, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      if (isRa) {
        let gstPct = Number(body.gstPct);
        if (![0, 18].includes(gstPct)) {
          gstPct = Number(items[0]?.gst_pct) === 0 ? 0 : 18;
        }
        const inclusive = quote.gst_mode === 'inclusive';
        const tax = inclusive
          ? Math.round(((thisBillGross * gstPct) / (100 + gstPct)) * 100) / 100
          : Math.round(((thisBillGross * gstPct) / 100) * 100) / 100;
        const taxable = inclusive ? Math.round((thisBillGross - tax) * 100) / 100 : thisBillGross;
        const grand = inclusive ? thisBillGross : Math.round((thisBillGross + tax) * 100) / 100;
        await ins.run(
          invId,
          milestoneLabel || `RA Bill ${raNumber}`,
          '998719',
          1,
          'Lot',
          taxable,
          gstPct,
          tax,
          taxable,
          0
        );
        await db
          .prepare(`UPDATE invoices SET subtotal = ?, tax_amount = ?, amount = ? WHERE id = ?`)
          .run(taxable, tax, grand, invId);
      } else {
        for (let idx = 0; idx < items.length; idx++) {
          const it = items[idx];
          const lineAmt = Number(it.amount != null ? it.amount : Number(it.qty || 0) * Number(it.rate || 0));
          let gstPct = Number(it.gst_pct != null ? it.gst_pct : 18);
          if (gstPct !== 0 && gstPct !== 18) gstPct = 18;
          const lineTax =
            it.tax_amount != null
              ? Number(it.tax_amount)
              : Math.round(((lineAmt * gstPct) / 100) * 100) / 100;
          await ins.run(
            invId,
            it.description || `Line ${idx + 1}`,
            it.hsn || null,
            Number(it.qty) || 1,
            it.unit || 'Nos',
            Number(it.rate) || 0,
            gstPct,
            lineTax,
            lineAmt,
            idx
          );
        }
      }

      try {
        await db
          .prepare(`INSERT INTO activity_log (user_id, message, entity_type, entity_id) VALUES (?, ?, 'invoice', ?)`)
          .run(req.user.id, `${req.user.name} created ${code} from ${quoteLabel}`, invId);
      } catch (_) {
        /* best-effort */
      }

      return invId;
    });

    const inv = await db.prepare(`${select} WHERE i.id = ?`).get(id);
    if (!inv) return res.status(500).json({ error: 'Invoice created but could not be loaded' });

    try {
      const client = await db.prepare('SELECT * FROM clients WHERE id = ?').get(quote.client_id);
      if (client?.phone || client?.email) {
        await queueNotification({
          channel: client.phone ? 'whatsapp' : 'email',
          recipient: client.phone || client.email,
          subject: `Invoice ${code}`,
          body: `Tax invoice ${code} for ₹${Number(amount).toLocaleString('en-IN')} · due ${fmtDate(dueDate)}`,
          entityType: 'invoice',
          entityId: id
        });
      }
    } catch (_) {
      /* notify is best-effort */
    }

    res.status(201).json({ invoice: await mapInvoice(inv, true) });
  } catch (err) {
    console.error('from-quotation', err);
    res.status(err.status || 500).json({ error: err.message || 'Could not create invoice from quotation' });
  }
});

router.post('/:id/credit-note', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const inv = await db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    const amount = Number(req.body?.amount != null ? req.body.amount : inv.amount);
    const code = await nextInvoiceCode('CN');
    const today = new Date().toISOString().slice(0, 10);
    const result = await db
      .prepare(
        `INSERT INTO invoices (code, client_id, quotation_id, invoice_date, due_date, subtotal, tax_amount, amount, amount_paid, status, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'CreditNote', ?, ?)`
      )
      .run(
        code,
        inv.client_id,
        inv.quotation_id,
        today,
        today,
        -Math.abs(amount),
        0,
        -Math.abs(amount),
        0,
        `Credit note against ${inv.code}`,
        req.user.id
      );
    await db
      .prepare(
        `INSERT INTO invoice_items (invoice_id, description, qty, unit, rate, amount, sort_order)
         VALUES (?, ?, 1, 'Lot', ?, ?, 0)`
      )
      .run(result.lastInsertRowid, `Credit against ${inv.code}`, -Math.abs(amount), -Math.abs(amount));
    const created = await db.prepare(`${select} WHERE i.id = ?`).get(result.lastInsertRowid);
    res.status(201).json({ invoice: await mapInvoice(created, true) });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Credit note failed' });
  }
});

router.post('/:id/pay', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const inv = await db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id);
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  const amount = Math.round(Number(req.body?.amount) * 100) / 100;
  const due = Math.max(0, Number(inv.amount || 0) - Number(inv.amount_paid || 0));
  if (!(amount > 0) || !Number.isFinite(amount)) return res.status(400).json({ error: 'Valid amount required' });
  if (amount > due + 0.005) return res.status(400).json({ error: 'Payment exceeds the invoice balance' });
  const paid = Math.round((Number(inv.amount_paid || 0) + amount) * 100) / 100;
  const status = paid >= Number(inv.amount) ? 'Paid' : 'Partial';
  await db.transaction(async (tx) => {
    await tx.prepare(`UPDATE invoices SET amount_paid = ?, status = ? WHERE id = ?`).run(paid, status, inv.id);
    await tx.prepare(
      `INSERT INTO payments (entity_type, entity_id, amount, method, status, reference, created_by)
       VALUES ('invoice', ?, ?, ?, 'Paid', ?, ?)`
    ).run(inv.id, amount, req.body?.method || 'UPI', req.body?.reference || null, req.user.id);
  });
  res.json({ ok: true, amountPaid: paid, status, balance: Math.max(0, Number(inv.amount) - paid) });
});

module.exports = router;
