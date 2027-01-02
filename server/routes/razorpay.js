const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { loadEnv } = require('../lib/supabase');

const router = express.Router();

function cfg() {
  const env = loadEnv();
  return {
    keyId: env.RAZORPAY_KEY_ID || null,
    keySecret: env.RAZORPAY_KEY_SECRET || null,
    enabled: Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET)
  };
}

async function getEntity(entityType, entityId) {
  const table = { quotation: 'quotations', invoice: 'invoices', order: 'orders' }[entityType];
  if (!table) return null;
  return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(entityId);
}

async function canAccessEntity(user, entity) {
  if (!entity) return false;
  if (user.role === 'admin' || user.role === 'manager') return true;
  if (user.role !== 'customer') return false;
  if (entity.customer_user_id != null) return String(entity.customer_user_id) === String(user.id);
  const account = await db.prepare('SELECT client_id FROM users WHERE id = ?').get(user.id);
  return account?.client_id != null && String(entity.client_id) === String(account.client_id);
}

function balanceDue(entityType, entity) {
  const total = Number(entity?.amount || 0);
  const paid = Number(entity?.amount_paid || 0);
  return Math.max(0, Math.round((total - paid) * 100) / 100);
}

function validSignature(secret, orderId, paymentId, signature) {
  const expected = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest();
  const received = Buffer.from(String(signature || ''), 'hex');
  return received.length === expected.length && crypto.timingSafeEqual(expected, received);
}

router.get('/status', requireAuth, async (_req, res) => {
  const c = cfg();
  res.json({
    enabled: c.enabled,
    keyId: c.keyId ? c.keyId.slice(0, 8) + '…' : null,
    mode: c.enabled ? 'live-keys-present' : 'disabled',
    note: c.enabled
      ? 'Razorpay keys found — orders can be created against Razorpay API.'
      : 'No RAZORPAY_KEY_ID/SECRET. Online checkout is disabled; no payment will be marked paid.'
  });
});

router.post('/order', requireAuth, async (req, res) => {
  const { entityType, entityId, amount } = req.body || {};
  const amtRaw = Number(amount);
  const amt = Math.round(amtRaw * 100) / 100;
  const id = Number(entityId);
  if (!['quotation', 'invoice', 'order'].includes(entityType) || !Number.isSafeInteger(id) || id <= 0 || !(amt > 0) || !Number.isFinite(amtRaw)) {
    return res.status(400).json({ error: 'entityType and amount required' });
  }
  const c = cfg();
  if (!c.enabled) {
    return res.status(503).json({ error: 'Online payments are not configured. Contact DeepKamal to arrange payment.' });
  }
  if (!['admin', 'manager', 'customer'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Not allowed' });
  }
  const entity = await getEntity(entityType, id);
  if (!entity) return res.status(404).json({ error: 'Payment item not found' });
  if (!(await canAccessEntity(req.user, entity))) return res.status(403).json({ error: 'Not allowed' });
  const due = balanceDue(entityType, entity);
  if (amt > due + 0.005) {
    return res.status(400).json({ error: `Payment exceeds the outstanding balance of ₹${due.toFixed(2)}` });
  }
  const receipt = `DK-${entityType}-${id}-${Date.now()}`;
  const local = await db
    .prepare(
      `INSERT INTO payments (entity_type, entity_id, amount, method, status, reference, notes, created_by)
       VALUES (?, ?, ?, 'Razorpay', 'Pending', ?, ?, ?)`
    )
    .run(entityType, id, amt, receipt, 'Awaiting Razorpay', req.user.id);

  // Real Razorpay REST without SDK dependency
  const auth = Buffer.from(`${c.keyId}:${c.keySecret}`).toString('base64');
  const body = JSON.stringify({
    amount: Math.round(amt * 100),
    currency: 'INR',
    receipt,
    notes: { entityType, entityId: String(entityId) }
  });

  try {
    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(12000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error?.description || 'Razorpay order failed');
    await db.prepare(`UPDATE payments SET reference = ? WHERE id = ?`).run(data.id, local.lastInsertRowid);
    return res.status(201).json({
      demo: false,
      paymentId: local.lastInsertRowid,
      orderId: data.id,
      amount: data.amount,
      currency: data.currency,
      keyId: c.keyId,
      receipt
    });
  } catch (err) {
    await db.prepare(`UPDATE payments SET status = 'Failed', notes = ? WHERE id = ?`).run(err.message, local.lastInsertRowid);
    return res.status(502).json({ error: 'Could not create the payment order. Please try again.' });
  }
});

router.post('/confirm', requireAuth, async (req, res) => {
  const { paymentId, razorpayPaymentId, razorpayOrderId, razorpaySignature } = req.body || {};
  const id = Number(paymentId);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: 'Valid paymentId required' });
  const pay = await db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
  if (!pay) return res.status(404).json({ error: 'Payment not found' });
  const c = cfg();
  if (!c.enabled) return res.status(503).json({ error: 'Online payments are not configured.' });
  if (pay.method !== 'Razorpay') return res.status(400).json({ error: 'This is not a Razorpay payment.' });
  const entity = await getEntity(pay.entity_type, pay.entity_id);
  if (!entity) return res.status(404).json({ error: 'Payment item not found' });
  if (!(await canAccessEntity(req.user, entity))) return res.status(403).json({ error: 'Not allowed' });
  if (pay.status === 'Paid') return res.json({ ok: true, status: 'Paid', alreadyProcessed: true });
  if (pay.status !== 'Pending') return res.status(409).json({ error: 'Payment is not pending.' });
  if (!razorpayPaymentId || !razorpayOrderId || !razorpaySignature || String(razorpayOrderId) !== String(pay.reference)) {
    return res.status(400).json({ error: 'Payment verification details are incomplete or do not match.' });
  }
  if (!validSignature(c.keySecret, razorpayOrderId, razorpayPaymentId, razorpaySignature)) {
    return res.status(400).json({ error: 'Invalid payment signature.' });
  }

  try {
    const auth = Buffer.from(`${c.keyId}:${c.keySecret}`).toString('base64');
    const verifyResponse = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(12000)
    });
    const verified = await verifyResponse.json().catch(() => ({}));
    if (!verifyResponse.ok || verified.status !== 'captured') {
      return res.status(409).json({ error: 'Payment has not been captured by Razorpay yet.' });
    }
    if (
      String(verified.order_id) !== String(pay.reference) ||
      Number(verified.amount) !== Math.round(Number(pay.amount) * 100) ||
      String(verified.currency || '').toUpperCase() !== 'INR'
    ) {
      return res.status(400).json({ error: 'Verified payment does not match the order amount.' });
    }

    await db.transaction(async (tx) => {
      const latest = await tx.prepare('SELECT * FROM payments WHERE id = ?').get(pay.id);
      if (!latest || latest.status !== 'Pending') return;
      const markedPaid = await tx
        .prepare(`UPDATE payments SET status = 'Paid', reference = ?, notes = ? WHERE id = ? AND status = 'Pending'`)
        .run(razorpayPaymentId, `Razorpay order ${razorpayOrderId}`, pay.id);
      if (!markedPaid.changes) return;
      const row = await getEntity(pay.entity_type, pay.entity_id);
      if (!row) throw new Error('Payment item not found');
      if (Number(latest.amount) > balanceDue(pay.entity_type, row) + 0.005) {
        throw new Error('Outstanding balance changed; this payment needs review.');
      }
      const paid = Math.round((Number(row.amount_paid || 0) + Number(latest.amount)) * 100) / 100;
      if (pay.entity_type === 'quotation') {
        await tx.prepare(`UPDATE quotations SET amount_paid = ? WHERE id = ?`).run(paid, row.id);
      } else if (pay.entity_type === 'invoice') {
        await tx.prepare(`UPDATE invoices SET amount_paid = ?, status = ? WHERE id = ?`).run(paid, paid >= Number(row.amount) ? 'Paid' : 'Partial', row.id);
      } else if (pay.entity_type === 'order') {
        const due = Math.max(0, Math.round((Number(row.amount) - paid) * 100) / 100);
        const paymentStatus = paid >= Number(row.amount) ? 'Paid' : paid >= Number(row.advance_due || 0) ? 'AdvancePaid' : 'AdvanceDue';
        await tx.prepare(
          `UPDATE orders SET amount_paid = ?, payment_status = ?, balance_due = ?,
             advance_paid_at = CASE WHEN ? >= advance_due THEN COALESCE(advance_paid_at, CURRENT_TIMESTAMP) ELSE advance_paid_at END,
             completion_paid_at = CASE WHEN ? >= amount THEN COALESCE(completion_paid_at, CURRENT_TIMESTAMP) ELSE completion_paid_at END
           WHERE id = ?`
        ).run(paid, paymentStatus, due, paid, paid, row.id);
      }
      await tx.prepare(`INSERT INTO activity_log (user_id, message, entity_type, entity_id) VALUES (?, ?, 'payment', ?)`)
        .run(req.user.id, `${req.user.name} verified online payment ₹${Number(latest.amount).toFixed(2)} on ${pay.entity_type} ${pay.entity_id}`, pay.id);
    });
    const finalPayment = await db.prepare('SELECT status FROM payments WHERE id = ?').get(pay.id);
    if (finalPayment?.status !== 'Paid') return res.status(409).json({ error: 'Payment was not committed. Retry verification.' });
    res.json({ ok: true, status: 'Paid' });
  } catch (err) {
    console.error('Razorpay verification failed:', err.message || err);
    res.status(502).json({ error: 'Could not verify the payment with Razorpay. Please retry.' });
  }
});

module.exports = router;
