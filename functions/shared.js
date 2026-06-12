const nodemailer = require('nodemailer');
const Busboy = require('busboy');

const MAIL_TO   = process.env.MAIL_TO   || 'agarwalsamajofnorthamerica@gmail.com';
const MAIL_FROM = process.env.MAIL_FROM || process.env.SMTP_USER;

const FIELD_LABELS = {
  firstName: 'First Name',
  lastName:  'Last Name',
  email:     'Email',
  phone:     'Phone',
  subject:   'Subject',
  message:   'Message'
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function label(field) {
  return FIELD_LABELS[field] || field.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
}

function buildHtml(title, fields) {
  const rows = Object.entries(fields)
    .filter(([, v]) => v && String(v).trim())
    .map(([k, v]) => `<tr><td style="padding:6px 12px;font-weight:bold;white-space:nowrap;color:#555">${escapeHtml(label(k))}</td><td style="padding:6px 12px">${escapeHtml(v)}</td></tr>`)
    .join('');
  return `
    <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto">
      <h2 style="background:#8B1A1A;color:#fff;padding:16px 20px;margin:0;border-radius:6px 6px 0 0">${escapeHtml(title)}</h2>
      <table style="width:100%;border-collapse:collapse;border:1px solid #ddd;border-top:none">${rows}</table>
      <p style="margin-top:16px;color:#999;font-size:12px">Sent from the Agarwal Samaj of North America website</p>
    </div>`;
}

function isValidEmail(e) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

function createTransporter() {
  return nodemailer.createTransport({
    host:   process.env.SMTP_HOST   || 'smtp.gmail.com',
    port:   Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true',
    auth:   { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
}

// Rate limiting (per instance; Cloud Armor recommended for multi-instance)
const _ratemap = new Map();
const RATE_LIMIT  = 5;
const RATE_WINDOW = 60 * 1000;

function isRateLimited(ip) {
  const now   = Date.now();
  const entry = _ratemap.get(ip) || { count: 0, start: now };
  if (now - entry.start > RATE_WINDOW) { entry.count = 0; entry.start = now; }
  entry.count++;
  _ratemap.set(ip, entry);
  if (_ratemap.size > 5000) {
    for (const [k, v] of _ratemap) { if (now - v.start > RATE_WINDOW) _ratemap.delete(k); }
  }
  return entry.count > RATE_LIMIT;
}

function handleCors(req, res) {
  const allowedRaw = process.env.ALLOWED_ORIGIN || '';
  const allowed = allowedRaw.split(',').map(o => o.trim()).filter(Boolean);
  const origin  = req.headers.origin || '';

  if (!allowed.length) {
    res.status(403).json({ error: 'ALLOWED_ORIGIN env var is not configured.' });
    return true;
  }

  if (!allowed.includes(origin)) {
    res.status(403).json({ error: 'Forbidden' });
    return true;
  }

  res.set('Access-Control-Allow-Origin', origin);
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return true;
  }
  return false;
}

function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    const fields = {};
    const bb = Busboy({ headers: req.headers });
    bb.on('field', (name, val) => { fields[name] = val; });
    bb.on('finish', () => resolve({ fields }));
    bb.on('error',  reject);
    if (req.rawBody) { bb.end(req.rawBody); } else { req.pipe(bb); }
  });
}

module.exports = { MAIL_TO, MAIL_FROM, buildHtml, isValidEmail, createTransporter, handleCors, parseMultipart, isRateLimited };
