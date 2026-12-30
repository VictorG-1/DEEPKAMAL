const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.post('/enqueue', requireAuth, async (req, res) => {
  const { action, payload, deviceId } = req.body || {};
  if (action !== 'attendance' || req.user.role !== 'resource') {
    return res.status(403).json({ error: 'Only a resource can queue an attendance update.' });
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return res.status(400).json({ error: 'An attendance payload is required.' });
  }
  if (!['Present', 'Half day', 'Absent'].includes(payload.status)) {
    return res.status(400).json({ error: 'Invalid attendance status.' });
  }
  if (payload.date && !/^\d{4}-\d{2}-\d{2}$/.test(String(payload.date))) {
    return res.status(400).json({ error: 'Invalid attendance date.' });
  }
  const queue = await db
    .prepare(`SELECT payload FROM offline_queue WHERE user_id = ? AND status = 'Pending' AND action = 'attendance'`)
    .all(req.user.id);
  const queuedDate = String(payload.date || '');
  if (queue.some((item) => {
    try {
      return String(JSON.parse(item.payload).date || '') === queuedDate;
    } catch {
      return false;
    }
  })) return res.status(409).json({ error: 'An attendance update for that date is already queued.' });
  const result = await db
    .prepare(
      `INSERT INTO offline_queue (device_id, user_id, action, payload, status)
       VALUES (?, ?, ?, ?, 'Pending')`
    )
    .run(deviceId || null, req.user.id, action, JSON.stringify(payload));
  res.status(201).json({ ok: true, id: result.lastInsertRowid });
});

router.post('/flush', requireAuth, async (req, res) => {
  const rows = await db
    .prepare(`SELECT * FROM offline_queue WHERE user_id = ? AND status = 'Pending' ORDER BY id`)
    .all(req.user.id);

  const results = [];
  for (const row of rows) {
    try {
      const payload = JSON.parse(row.payload);
      if (row.action === 'attendance') {
        if (req.user.role !== 'resource' || !['Present', 'Half day', 'Absent'].includes(payload.status)) {
          throw new Error('Unsupported offline attendance action.');
        }
        const day = payload.date || new Date().toISOString().slice(0, 10);
        await db.prepare(
          `INSERT INTO attendance (user_id, date, status, site_id)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id, date) DO UPDATE SET status = excluded.status`
        ).run(req.user.id, day, payload.status || 'Present', payload.siteId || null);
      } else {
        throw new Error('Unsupported offline action. Reconnect and submit it again from the app.');
      }
      await db.prepare(`UPDATE offline_queue SET status = 'Done', processed_at = datetime('now') WHERE id = ?`).run(row.id);
      results.push({ id: row.id, ok: true });
    } catch (err) {
      await db.prepare(`UPDATE offline_queue SET status = 'Error' WHERE id = ?`).run(row.id);
      results.push({ id: row.id, ok: false, error: err.message });
    }
  }
  res.json({ processed: results.length, results });
});

router.get('/pending', requireAuth, async (req, res) => {
  const rows = await db
    .prepare(`SELECT id, action, status, created_at FROM offline_queue WHERE user_id = ? AND status = 'Pending'`)
    .all(req.user.id);
  res.json({ pending: rows });
});

module.exports = router;
