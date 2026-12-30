const express = require('express');
const fs = require('fs');
const multer = require('multer');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { uploadsDir: resolveUploadsDir, isServerless } = require('../lib/paths');
const { insertPhoto, resolveSiteWorkId } = require('../lib/work-photos');

const router = express.Router();
const uploadsDir = resolveUploadsDir();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const safe = String(file.originalname || 'photo').replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${safe}`);
  }
});
const upload = multer({
  storage,
  // Keep the base64 payload below the work_evidence text limit so every
  // production photo is durable in Postgres (Vercel /tmp is not persistent).
  limits: { fileSize: 2_500_000 },
  fileFilter: (_req, file, cb) => {
    if (!/^image\//.test(file.mimetype)) return cb(new Error('Only images allowed'));
    cb(null, true);
  }
});

router.post(
  '/evidence',
  requireAuth,
  requireRole('admin', 'manager', 'resource'),
  upload.single('photo'),
  async (req, res) => {
    try {
      const ticketId = req.body.ticketId ? Number(req.body.ticketId) : null;
      let siteWorkId = req.body.siteWorkId ? Number(req.body.siteWorkId) : null;
      let ticket = null;
      if (req.user.role === 'resource' && !ticketId) {
        return res.status(403).json({ error: 'Field evidence must be linked to an assigned ticket.' });
      }
      if (ticketId) {
        ticket = await db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId);
        if (!ticket) return res.status(404).json({ error: 'Ticket not found.' });
        if (req.user.role === 'resource' && String(ticket.assigned_user_id) !== String(req.user.id)) {
          return res.status(403).json({ error: 'This job is not assigned to you.' });
        }
        if (String(req.body.complete) === 'true' && !ticket.complete_verified_at) {
          return res.status(400).json({ error: 'Customer completion OTP required before closing the job.', needsCompleteOtp: true });
        }
      }
      const photoPath = req.file && !isServerless ? `/uploads/${req.file.filename}` : null;
      let photoData = null;
      if (req.file?.path) {
        try {
          const buf = fs.readFileSync(req.file.path);
          if (buf.length) {
            photoData = `data:${req.file.mimetype || 'image/jpeg'};base64,${buf.toString('base64')}`;
          }
        } catch (_) {
          /* keep disk path */
        }
      }
      if (!req.file || (!photoData && isServerless)) {
        return res.status(400).json({ error: 'Could not store the image. Please upload a smaller image and retry.' });
      }
      if (isServerless && req.file?.path) {
        try {
          fs.unlinkSync(req.file.path);
        } catch (_) {
          /* Vercel removes /tmp files when the function is recycled. */
        }
      }
      siteWorkId = await resolveSiteWorkId({ siteWorkId, ticketId });
      const evidenceId = await insertPhoto({
        siteWorkId,
        ticketId,
        userId: req.user.id,
        notes: req.body.notes || 'Site evidence',
        photoData,
        photoPath,
        latitude: req.body.latitude,
        longitude: req.body.longitude,
        capturedAt: req.body.capturedAt || new Date().toISOString()
      });
      const result = { lastInsertRowid: evidenceId };

      if (ticketId && String(req.body.complete) === 'true') {
        await db.prepare(`UPDATE tickets SET status = 'Resolved', updated_at = datetime('now') WHERE id = ?`).run(ticketId);
        if (ticket?.assigned_user_id) {
          await db.prepare(`UPDATE users SET availability = 'Available' WHERE id = ?`).run(ticket.assigned_user_id);
        }
        if (ticket?.order_id) {
          const order = await db.prepare('SELECT * FROM orders WHERE id = ?').get(ticket.order_id);
          if (order) {
            const balance = Math.max(0, Number(order.amount) - Number(order.amount_paid || 0));
            await db
              .prepare(
                `UPDATE orders SET balance_due = ?, payment_status = ?, status = 'COMPLETED' WHERE id = ?`
              )
              .run(balance, balance > 0 ? 'BalanceDue' : 'Paid', order.id);
          }
        }
      }

      await db.prepare(`INSERT INTO activity_log (user_id, message, entity_type, entity_id) VALUES (?, ?, 'evidence', ?)`)
        .run(req.user.id, `${req.user.name} uploaded site evidence`, result.lastInsertRowid);

      res.status(201).json({ ok: true, id: result.lastInsertRowid, photoPath });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  }
);

module.exports = router;
