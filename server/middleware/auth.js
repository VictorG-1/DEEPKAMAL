const jwt = require('jsonwebtoken');

const DEV_FALLBACK = 'deepkamal-dev-secret-change-in-production';
const rawSecret = String(process.env.JWT_SECRET || '').trim();
const onVercel = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';

if (onVercel && (!rawSecret || rawSecret === DEV_FALLBACK)) {
  throw new Error(
    'JWT_SECRET must be set to a strong unique value in production (Vercel → Environment Variables).'
  );
}

const JWT_SECRET = rawSecret || DEV_FALLBACK;

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have access to this action' });
    }
    next();
  };
}

module.exports = { JWT_SECRET, signToken, requireAuth, requireRole };
