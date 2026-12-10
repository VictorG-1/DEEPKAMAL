const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { photosForWork, sanitizePhotoData, photoCountForWork, insertPhoto } = require('../lib/work-photos');

const router = express.Router();

function mapWork(w, extra = {}) {
  return {
    id: w.id,
    client: w.client_name,
    clientId: w.client_id,
    title: w.title,
    location: w.client_location || w.site_name,
    progress: w.progress,
    dueDate: w.due_date,
    team: w.team,
    status: w.status,
    ...extra
  };
}

async function loadWorkRow(id) {
  return db
    .prepare(
      `SELECT w.*, c.name AS client_name, c.location AS client_location, s.name AS site_name
         FROM site_works w
         LEFT JOIN clients c ON c.id = w.client_id
         LEFT JOIN sites s ON s.id = w.site_id
        WHERE w.id = ?`
    )
    .get(id);
}

router.get('/', requireAuth, requireRole('admin', 'manager', 'resource'), async (_req, res) => {
  const rows = await db
    .prepare(
      `SELECT w.*, c.name AS client_name, c.location AS client_location, s.name AS site_name
         FROM site_works w
         LEFT JOIN clients c ON c.id = w.client_id
         LEFT JOIN sites s ON s.id = w.site_id
        WHERE w.status IN ('ACTIVE', 'COMPLETED')
        ORDER BY CASE w.status WHEN 'ACTIVE' THEN 0 ELSE 1 END, w.id DESC`
    )
    .all();
  const works = [];
  for (const w of rows) {
    const photoCount = await photoCountForWork(w.id, w.client_id);
    works.push(mapWork(w, { photoCount }));
  }
  res.json({ works });
});

router.get('/:id/photos', requireAuth, requireRole('admin', 'manager', 'resource'), async (req, res) => {
  const work = await loadWorkRow(req.params.id);
  if (!work) return res.status(404).json({ error: 'Work not found' });
  const photos = await photosForWork(work.id, { includeData: true });
  res.json({ work: mapWork(work), photos });
});

router.post('/:id/photos', requireAuth, requireRole('admin', 'manager', 'resource'), async (req, res) => {
  const work = await loadWorkRow(req.params.id);
  if (!work) return res.status(404).json({ error: 'Work not found' });
  let photoData;
  try {
    photoData = sanitizePhotoData(req.body?.photoData);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  if (!photoData) return res.status(400).json({ error: 'Photo is required' });
  const id = await insertPhoto({
    siteWorkId: work.id,
    userId: req.user.id,
    notes: req.body?.notes || 'Site photo',
    photoData,
    capturedAt: new Date().toISOString()
  });
  await db
    .prepare(`INSERT INTO activity_log (user_id, message, entity_type, entity_id) VALUES (?, ?, 'evidence', ?)`)
    .run(req.user.id, `${req.user.name} uploaded site work photo`, id);
  const photos = await photosForWork(work.id, { includeData: true });
  res.status(201).json({ ok: true, id, photos });
});

router.post('/', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const { title, clientId, siteId, team, dueDate, progress } = req.body || {};
  if (!title || !clientId) {
    return res.status(400).json({ error: 'title and clientId are required' });
  }
  const result = await db
    .prepare(
      `INSERT INTO site_works (title, client_id, site_id, team, progress, due_date, status)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`
    )
    .run(title, clientId, siteId || null, team || 'Unassigned', progress || 0, dueDate || null);
  await db
    .prepare(`INSERT INTO activity_log (user_id, message, entity_type, entity_id) VALUES (?, ?, 'site_work', ?)`)
    .run(req.user.id, `${req.user.name} scheduled site work: ${title}`, result.lastInsertRowid);

  const w = await loadWorkRow(result.lastInsertRowid);
  res.status(201).json({ work: mapWork(w, { photoCount: 0 }) });
});

router.patch('/:id', requireAuth, requireRole('admin', 'manager', 'resource'), async (req, res) => {
  const work = await db.prepare('SELECT * FROM site_works WHERE id = ?').get(req.params.id);
  if (!work) return res.status(404).json({ error: 'Work not found' });
  const { progress, status, team, dueDate } = req.body || {};
  await db
    .prepare(
      `UPDATE site_works SET
        progress = COALESCE(?, progress),
        status = COALESCE(?, status),
        team = COALESCE(?, team),
        due_date = COALESCE(?, due_date)
       WHERE id = ?`
    )
    .run(
      progress != null ? Number(progress) : null,
      status || null,
      team || null,
      dueDate || null,
      work.id
    );
  const w = await loadWorkRow(work.id);
  res.json({ work: mapWork(w) });
});

module.exports = router;
