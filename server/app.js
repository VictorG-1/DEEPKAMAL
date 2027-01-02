/**
 * Express app (no listen). Used by local server, Vercel (api/index.js), Render/Railway.
 * Vercel requires DATABASE_URL → Supabase Postgres (SQLite is ephemeral on serverless).
 */
const path = require('path');
const express = require('express');
const cors = require('cors');

const db = require('./db');
const seedModule = require('./seed');
const { uploadsDir: resolveUploadsDir, publicDir: resolvePublicDir, isServerless } = require('./lib/paths');

const authRoutes = require('./routes/auth');
const ticketRoutes = require('./routes/tickets');
const peopleRoutes = require('./routes/people');
const attendanceRoutes = require('./routes/attendance');
const clientRoutes = require('./routes/clients');
const serviceRoutes = require('./routes/services');
const quotationRoutes = require('./routes/quotations');
const materialRoutes = require('./routes/materials');
const bankRoutes = require('./routes/banks');
const dashboardRoutes = require('./routes/dashboard');
const feedbackRoutes = require('./routes/feedback');
const complaintRoutes = require('./routes/complaints');
const workRoutes = require('./routes/works');
const approvalRoutes = require('./routes/approvals');
const dbStatusRoutes = require('./routes/dbstatus');
const inventoryRoutes = require('./routes/inventory');
const paymentRoutes = require('./routes/payments');
const uploadRoutes = require('./routes/uploads');
const assetRoutes = require('./routes/assets');
const amcRoutes = require('./routes/amc');
const invoiceRoutes = require('./routes/invoices');
const accountNoteRoutes = require('./routes/account-notes');
const vendorRoutes = require('./routes/vendors');
const razorpayRoutes = require('./routes/razorpay');
const notificationRoutes = require('./routes/notifications');
const offlineRoutes = require('./routes/offline');
const costingRoutes = require('./routes/costing');
const printRoutes = require('./routes/print');
const { status: supabaseStatus } = require('./lib/supabase');

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.set('X-Frame-Options', 'DENY');
  res.set('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()');
  next();
});

// Express 4: catch async route rejections so one bad query doesn't kill the process
const Layer = require('express/lib/router/layer');
const _layerHandle = Layer.prototype.handle_request;
Layer.prototype.handle_request = function handleRequestPatched(req, res, next) {
  const ret = _layerHandle.call(this, req, res, next);
  if (ret && typeof ret.catch === 'function') ret.catch(next);
  return ret;
};

const uploadsDir = resolveUploadsDir();
const publicDir = resolvePublicDir();

const corsOrigins = [
  'https://deep-kamal.vercel.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:4173',
  'http://127.0.0.1:4173'
];
if (process.env.APP_ORIGIN) corsOrigins.push(String(process.env.APP_ORIGIN).trim());

app.use(
  cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      if (corsOrigins.includes(origin)) return cb(null, true);
      if (/^https:\/\/deep-kamal[\w-]*\.vercel\.app$/.test(origin)) return cb(null, true);
      if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return cb(null, true);
      return cb(null, false);
    },
    credentials: true
  })
);
app.use(async (req, res, next) => {
  // Skip seed gate on Vercel / health — seed is a local bootstrap only
  if (isServerless) return next();
  if (req.path === '/api/health' || req.path === '/api/health/') return next();
  try {
    await seedModule.getReady();
    next();
  } catch (e) {
    console.error('Seed gate error:', e.message || e);
    next(e);
  }
});

app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(uploadsDir));
app.get('/favicon.ico', (_req, res) => {
  res.type('image/x-icon').sendFile(path.join(publicDir, 'favicon.ico'));
});
app.use(express.static(publicDir));

app.get('/api/health', async (_req, res) => {
  const host = process.env.VERCEL
    ? 'vercel'
    : process.env.RENDER
      ? 'render'
      : process.env.RAILWAY_ENVIRONMENT
        ? 'railway'
        : 'node';
  try {
    if (db.driver === 'none') {
      return res.status(503).json({
        ok: false,
        service: 'DeepKamal API',
        host,
        error: 'DATABASE_URL missing',
        hint: 'Add DATABASE_URL in Vercel → Settings → Environment Variables, then Redeploy.'
      });
    }
    const users = Number((await db.prepare('SELECT COUNT(*) AS c FROM users').get()).c);
    const services = Number((await db.prepare('SELECT COUNT(*) AS c FROM services').get()).c);
    const sb = supabaseStatus();
    res.json({
      ok: true,
      service: 'DeepKamal API',
      time: new Date().toISOString(),
      driver: db.driver || 'unknown',
      users,
      services,
      supabase: {
        enabled: Boolean(sb?.enabled),
        mode: sb?.mode || null,
        databaseUrlConfigured: Boolean(sb?.databaseUrlConfigured)
      },
      host
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      service: 'DeepKamal API',
      host,
      error: err.message || String(err)
    });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/people', peopleRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/quotations', quotationRoutes);
app.use('/api/materials', materialRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/amc', amcRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/account-notes', accountNoteRoutes);
app.use('/api/vendors', vendorRoutes);
app.use('/api/razorpay', razorpayRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/offline', offlineRoutes);
app.use('/api/costing', costingRoutes);
app.use('/api/print', printRoutes);
app.use('/print', printRoutes);
app.use('/api/banks', bankRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/works', workRoutes);
app.use('/api/approvals', approvalRoutes);
app.use('/api/analytics', require('./routes/analytics'));
app.use('/api/db', dbStatusRoutes);

app.get('/a/:token', (_req, res) => {
  res.sendFile(path.join(publicDir, 'asset-scan.html'));
});

// Dedicated role login portals (same SPA, path selects the portal)
['/owner', '/admin', '/manager', '/partner', '/labour', '/customer'].forEach((p) => {
  app.get(p, (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });
});

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  if (req.path.startsWith('/print/')) return next();
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.use((err, _req, res, _next) => {
  if (err?.code === 'PAYROLL_SCHEMA_MISSING') {
    return res.status(503).json({ error: err.message, code: err.code });
  }
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Site photos must be 2.5 MB or smaller. Compress the image and retry.' });
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;
