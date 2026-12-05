const router = require('express').Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../db');
const { AppError, wrap } = require('../utils/errors');
const { PHONE_RE, EMAIL_RE, clean, normPhone, passwordError } = require('../utils/validate');
const { issueSession, clearSession, requireAuth } = require('../middleware/auth');

const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12); // keeps login timing the same for unknown users
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const publicUser = (id) => db.prepare('SELECT id, full_name, email, phone, wallet_balance, role, created_at FROM users WHERE id = ?').get(id);

router.post('/signup', wrap(async (req, res) => {
  const full_name = clean(req.body.full_name);
  const email = clean(req.body.email).toLowerCase();
  const phone = normPhone(req.body.phone);
  const { password, confirm_password } = req.body;

  const fields = {};
  if (full_name.length < 3 || full_name.length > 80) fields.full_name = 'Enter your full name (3 to 80 characters)';
  if (!EMAIL_RE.test(email) || email.length > 120) fields.email = 'Enter a valid email address';
  if (!PHONE_RE.test(phone)) fields.phone = 'Enter a valid Nigerian number, e.g. 08031234567';
  const pe = passwordError(password);
  if (pe) fields.password = pe;
  else if (password !== confirm_password) fields.confirm_password = 'Passwords do not match';
  if (Object.keys(fields).length) throw new AppError(400, 'Fix the highlighted fields and try again', fields);

  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) fields.email = 'This email is already registered';
  if (db.prepare('SELECT 1 FROM users WHERE phone = ?').get(phone)) fields.phone = 'This phone number is already registered';
  if (Object.keys(fields).length) throw new AppError(409, 'An account with these details already exists', fields);

  const hash = await bcrypt.hash(password, 12);
  let id;
  try {
    id = db.prepare('INSERT INTO users (full_name, email, phone, password_hash) VALUES (?, ?, ?, ?)')
      .run(full_name, email, phone, hash).lastInsertRowid;
  } catch (e) {
    if (String(e.code).startsWith('SQLITE_CONSTRAINT')) throw new AppError(409, 'Email or phone number is already registered');
    throw e;
  }
  issueSession(res, id);
  res.status(201).json({ user: publicUser(id) });
}));

router.post('/login', wrap(async (req, res) => {
  const identifier = clean(req.body.identifier);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!identifier || !password) throw new AppError(400, 'Enter your email or phone number and your password');

  const user = identifier.includes('@')
    ? db.prepare('SELECT * FROM users WHERE email = ?').get(identifier.toLowerCase())
    : db.prepare('SELECT * FROM users WHERE phone = ?').get(normPhone(identifier));

  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) throw new AppError(401, 'Incorrect email/phone or password');

  issueSession(res, user.id);
  res.json({ user: publicUser(user.id) });
}));

router.post('/logout', (req, res) => { clearSession(res); res.json({ ok: true }); });

router.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

// Forgot password. Always answers the same way so nobody can probe which emails exist.
router.post('/forgot', wrap(async (req, res) => {
  const email = clean(req.body.email).toLowerCase();
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    db.prepare('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(user.id, sha256(token), expires);
    const link = `${require('../config').appUrl}/forgot.html?token=${token}`;
    // TODO: send this link by email (Resend, Brevo, SendGrid, SMTP...). For now it is printed to the server console.
    console.log(`[password reset] ${email} -> ${link}`);
  }
  res.json({ message: 'If that email is registered, a reset link has been sent.' });
}));

router.post('/reset', wrap(async (req, res) => {
  const token = String(req.body.token || '');
  const pe = passwordError(req.body.password);
  if (pe) throw new AppError(400, pe, { password: pe });
  const row = db.prepare('SELECT * FROM password_resets WHERE token_hash = ? AND used = 0').get(sha256(token));
  if (!row || new Date(row.expires_at) < new Date()) throw new AppError(400, 'This reset link is invalid or has expired. Request a new one.');
  const hash = await bcrypt.hash(req.body.password, 12);
  db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, row.user_id);
    db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ?').run(row.user_id);
  })();
  res.json({ message: 'Password updated. You can log in now.' });
}));

module.exports = router;
