const router = require('express').Router();
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

router.get('/', requireAuth, (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const rows = db.prepare(
    `SELECT id, type, network, plan_label, phone_number, amount, status, reference, note, created_at
     FROM transactions WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`
  ).all(req.user.id, limit, (page - 1) * limit);
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM transactions WHERE user_id = ?').get(req.user.id);
  res.json({ rows, total, page, limit });
});

module.exports = router;
