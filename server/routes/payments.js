const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireAuth, requireRole('admin', 'manager'), async (_req, res) => {
  const rows = (await db
    .prepare(`SELECT * FROM payments ORDER BY id DESC LIMIT 100`)
    .all())
    .map((p) => ({
      id: p.id,
      entityType: p.entity_type,
      entityId: p.entity_id,
      amount: p.amount,
      method: p.method,
      status: p.status,
      reference: p.reference,
      notes: p.notes,
      createdAt: p.created_at
    }));
  res.json({ payments: rows });
});

// Manual cash/UPI receipts are staff actions. Customers must use the verified
// gateway flow; otherwise any signed-in customer could mark their own balance paid.
router.post('/', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const { entityType, entityId, amount, method, reference, notes } = req.body || {};
    if (!['quotation', 'order'].includes(entityType)) {
      return res.status(400).json({ error: 'entityType must be quotation or order' });
    }
    const amt = Math.round(Number(amount) * 100) / 100;
    const id = Number(entityId);
    if (!(amt > 0) || !Number.isFinite(amt) || !Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Valid entityId and amount are required' });
    }

    if (entityType === 'quotation') {
      const quote = await db.prepare('SELECT * FROM quotations WHERE id = ?').get(id);
      if (!quote) return res.status(404).json({ error: 'Quotation not found' });
      if (amt > Math.max(0, Number(quote.amount) - Number(quote.amount_paid || 0)) + 0.005) {
        return res.status(400).json({ error: 'Payment exceeds the outstanding balance' });
      }
      const paid = Math.round((Number(quote.amount_paid || 0) + amt) * 100) / 100;
      const result = await db.transaction(async (tx) => {
        const payment = await tx.prepare(
          `INSERT INTO payments (entity_type, entity_id, amount, method, status, reference, notes, created_by)
           VALUES ('quotation', ?, ?, ?, 'Paid', ?, ?, ?)`
        ).run(quote.id, amt, method || 'UPI', reference || null, notes || null, req.user.id);
        await tx.prepare(`UPDATE quotations SET amount_paid = ?, updated_at = datetime('now') WHERE id = ?`).run(paid, quote.id);
        await tx.prepare(`INSERT INTO activity_log (user_id, message, entity_type, entity_id) VALUES (?, ?, 'payment', ?)`)
          .run(req.user.id, `${req.user.name} recorded ₹${amt} on ${quote.code}`, payment.lastInsertRowid);
        return payment;
      });

      return res.status(201).json({
        ok: true,
        paymentId: result.lastInsertRowid,
        amountPaid: paid,
        balance: Math.max(0, Math.round((Number(quote.amount) - paid) * 100) / 100)
      });
    }

    // order
    const order = await db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (amt > Math.max(0, Number(order.amount) - Number(order.amount_paid || 0)) + 0.005) {
      return res.status(400).json({ error: 'Payment exceeds the outstanding balance' });
    }

    const paid = Math.round((Number(order.amount_paid || 0) + amt) * 100) / 100;
    const paymentStatus = paid >= Number(order.amount) ? 'Paid' : paid >= Number(order.advance_due || 0) ? 'AdvancePaid' : 'AdvanceDue';
    const balance = Math.max(0, Math.round((Number(order.amount) - paid) * 100) / 100);
    const result = await db.transaction(async (tx) => {
      const payment = await tx.prepare(
        `INSERT INTO payments (entity_type, entity_id, amount, method, status, reference, notes, created_by)
         VALUES ('order', ?, ?, ?, 'Paid', ?, ?, ?)`
      ).run(order.id, amt, method || 'UPI', reference || null, notes || null, req.user.id);
      await tx.prepare(
        `UPDATE orders SET amount_paid = ?, payment_status = ?, balance_due = ?,
           advance_paid_at = CASE WHEN ? >= advance_due THEN COALESCE(advance_paid_at, CURRENT_TIMESTAMP) ELSE advance_paid_at END,
           completion_paid_at = CASE WHEN ? >= amount THEN COALESCE(completion_paid_at, CURRENT_TIMESTAMP) ELSE completion_paid_at END
         WHERE id = ?`
      ).run(paid, paymentStatus, balance, paid, paid, order.id);
      return payment;
    });

    res.status(201).json({
      ok: true,
      paymentId: result.lastInsertRowid,
      amountPaid: paid,
      paymentStatus,
      balance
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
