const {
  MAIL_TO, MAIL_FROM,
  buildHtml, isValidEmail,
  createTransporter, handleCors, parseMultipart, isRateLimited
} = require('./shared');

const HONEYPOT = 'website';

const FIELD_MAX = {
  firstName: 60,
  lastName:  60,
  email:     254,
  phone:     20,
  subject:   120,
  message:   2000
};

const VALID_SUBJECTS = new Set([
  'Membership Inquiry',
  'Event Information',
  'Donation / Sponsorship',
  'Parichay Sammelan',
  'Volunteer Opportunities',
  'General Inquiry'
]);

exports.sendMessage = async (req, res) => {
  if (handleCors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
  if (isRateLimited(ip)) return res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });

  const { fields } = await parseMultipart(req);
  if (fields[HONEYPOT]) return res.status(400).json({ error: 'Spam detected.' });

  for (const [key, max] of Object.entries(FIELD_MAX)) {
    if (fields[key]) fields[key] = String(fields[key]).slice(0, max);
  }

  const { firstName, lastName, email, phone, subject, message } = fields;

  if (!firstName?.trim())        return res.status(400).json({ error: 'First name is required.' });
  if (!isValidEmail(email?.trim())) return res.status(400).json({ error: 'A valid email address is required.' });
  if (!message?.trim())          return res.status(400).json({ error: 'Message is required.' });
  if (subject && !VALID_SUBJECTS.has(subject)) return res.status(400).json({ error: 'Invalid subject.' });

  const displayName = [firstName.trim(), lastName?.trim()].filter(Boolean).join(' ');
  const emailSubject = subject
    ? `[ASONA] ${subject} — from ${displayName}`
    : `[ASONA] Message from ${displayName}`;

  try {
    await createTransporter().sendMail({
      from:    MAIL_FROM,
      to:      MAIL_TO,
      replyTo: email.trim(),
      subject: emailSubject,
      html: buildHtml('New Message — Agarwal Samaj of North America', {
        firstName, lastName, email, phone, subject, message
      })
    });
    res.json({ success: true });
  } catch (err) {
    console.error('sendMessage:', err);
    res.status(500).json({ error: 'Unable to send your message. Please try again.' });
  }
};
