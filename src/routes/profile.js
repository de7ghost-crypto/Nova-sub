const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('../db');
const { AppError, wrap } = require('../utils/errors');
const { requireAuth } = require('../middleware/auth');
const { PHONE_RE, clean, normPhone, passwordError } = require('../utils/validate');

router.put('/', requireAuth, (req, res) => {
  const full_name = clean(req.body.full_name);
  const phone = normPhone(req.body.phone);
  const fields = {};
  if (full_name.length < 3 || full_name.length > 80) fields.full_name = 'Enter your full name (3 to 80 characters)';
  if (!PHONE_RE.test(phone)) fields.phone = 'Enter a valid Nigerian number, e.g. 08031234567';
  if (Object.keys(fields).length) throw new AppError(400, 'Fix the highlighted fields and try again', fields);
  if (db.prepare('SELECT 1 FROM users WHERE phone = ? AND id <> ?').get(phone, req.user.id))
    throw new AppError(409, 'That phone number belongs to another account', { phone: 'This phone number is already registered' });
  db.prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?').run(full_name, phone, req.user.id);
  res.json({ message: 'Profile updated', user: { ...req.user, full_name, phone } });
});

router.put('/password', requireAuth, wrap(async (req, res) => {
  const { current_password, new_password } = req.body;
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (typeof current_password !== 'string' || !(await bcrypt.compare(current_password, row.password_hash)))
    throw new AppError(400, 'Your current password is incorrect', { current_password: 'Incorrect password' });
  const pe = passwordError(new_password);
  if (pe) throw new AppError(400, pe, { new_password: pe });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await bcrypt.hash(new_password, 12), req.user.id);
  res.json({ message: 'Password changed' });
}));

module.exports = router;
