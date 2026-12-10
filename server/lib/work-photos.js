const db = require('../db');

const MAX_PHOTO_CHARS = 3_500_000;

const PHOTO_SQL = `
  SELECT e.id, e.site_work_id, e.ticket_id, e.user_id, e.captured_at, e.notes,
         e.photo_path, e.photo_data,
         u.name AS user_name,
         t.code AS ticket_code,
         t.client_id AS ticket_client_id,
         w.client_id AS work_client_id,
         w.title AS work_title
    FROM work_evidence e
    LEFT JOIN users u ON u.id = e.user_id
    LEFT JOIN tickets t ON t.id = e.ticket_id
    LEFT JOIN site_works w ON w.id = e.site_work_id
`;

function hasStoredPhoto(row) {
  return Boolean((row.photo_data && String(row.photo_data).length > 20) || row.photo_path);
}

function mapPhoto(e, { includeData = true } = {}) {
  const data = e.photo_data && String(e.photo_data).length > 20 ? e.photo_data : null;
  return {
    id: e.id,
    siteWorkId: e.site_work_id || null,
    ticketId: e.ticket_id || null,
    ticketCode: e.ticket_code || null,
    workTitle: e.work_title || null,
    userName: e.user_name || 'Team',
    notes: e.notes || '',
    capturedAt: e.captured_at,
    hasPhoto: hasStoredPhoto(e),
    photoData: includeData ? data : null,
    photoPath: e.photo_path || null
  };
}

function sanitizePhotoData(raw) {
  if (raw == null || raw === '') return null;
  const s = String(raw).trim();
  if (!s.startsWith('data:image/')) throw new Error('Photo must be an image');
  if (s.length > MAX_PHOTO_CHARS) throw new Error('Photo is too large (max ~2.5 MB)');
  return s;
}

async function photosForWork(workId, opts = {}) {
  const work = await db.prepare('SELECT * FROM site_works WHERE id = ?').get(workId);
  if (!work) return [];
  const rows = await db
    .prepare(
      `${PHOTO_SQL}
       WHERE e.site_work_id = ?
          OR (t.client_id IS NOT NULL AND t.client_id = ?)
       ORDER BY e.id DESC
       LIMIT 80`
    )
    .all(workId, work.client_id);
  return rows.filter(hasStoredPhoto).map((r) => mapPhoto(r, opts));
}

async function photosForClient(clientId, opts = {}) {
  const rows = await db
    .prepare(
      `${PHOTO_SQL}
       WHERE COALESCE(w.client_id, t.client_id) = ?
       ORDER BY e.id DESC
       LIMIT 120`
    )
    .all(clientId);
  return rows.filter(hasStoredPhoto).map((r) => mapPhoto(r, opts));
}

async function photoCountForWork(workId, clientId) {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS c
         FROM work_evidence e
         LEFT JOIN tickets t ON t.id = e.ticket_id
        WHERE (e.site_work_id = ? OR (t.client_id IS NOT NULL AND t.client_id = ?))
          AND (e.photo_data IS NOT NULL OR e.photo_path IS NOT NULL)`
    )
    .get(workId, clientId);
  return Number(row?.c || 0);
}

async function photoCountForClient(clientId) {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS c
         FROM work_evidence e
         LEFT JOIN tickets t ON t.id = e.ticket_id
         LEFT JOIN site_works w ON w.id = e.site_work_id
        WHERE COALESCE(w.client_id, t.client_id) = ?
          AND (e.photo_data IS NOT NULL OR e.photo_path IS NOT NULL)`
    )
    .get(clientId);
  return Number(row?.c || 0);
}

async function resolveSiteWorkId({ siteWorkId, ticketId, clientId }) {
  if (siteWorkId) return Number(siteWorkId);
  let cid = clientId ? Number(clientId) : null;
  if (!cid && ticketId) {
    const t = await db.prepare('SELECT client_id FROM tickets WHERE id = ?').get(ticketId);
    cid = t?.client_id || null;
  }
  if (!cid) return null;
  const existing = await db
    .prepare(
      `SELECT id FROM site_works WHERE client_id = ? AND status = 'ACTIVE' ORDER BY id DESC LIMIT 1`
    )
    .get(cid);
  if (existing) return existing.id;
  const created = await db
    .prepare(
      `INSERT INTO site_works (title, client_id, team, progress, status)
       VALUES (?, ?, 'Field', 0, 'ACTIVE')`
    )
    .run('Site photos', cid);
  return created.lastInsertRowid;
}

async function insertPhoto({
  siteWorkId,
  ticketId,
  userId,
  notes,
  photoData,
  photoPath,
  latitude,
  longitude,
  capturedAt
}) {
  const result = await db
    .prepare(
      `INSERT INTO work_evidence (site_work_id, ticket_id, user_id, captured_at, latitude, longitude, notes, photo_path, photo_data)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      siteWorkId || null,
      ticketId || null,
      userId,
      capturedAt || new Date().toISOString(),
      latitude != null && latitude !== '' ? Number(latitude) : null,
      longitude != null && longitude !== '' ? Number(longitude) : null,
      notes || 'Site photo',
      photoPath || null,
      photoData || null
    );
  return result.lastInsertRowid;
}

module.exports = {
  mapPhoto,
  sanitizePhotoData,
  photosForWork,
  photosForClient,
  photoCountForWork,
  photoCountForClient,
  resolveSiteWorkId,
  insertPhoto,
  MAX_PHOTO_CHARS
};
