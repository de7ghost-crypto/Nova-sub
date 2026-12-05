const router = require('express').Router();
const db = require('../db');
const { AppError, wrap } = require('../utils/errors');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { NETWORKS, clean } = require('../utils/validate');
const wallet = require('../services/wallet');

router.use(requireAuth, requireAdmin);

router.get('/stats', (req, res) => {
  const one = (sql) => db.prepare(sql).get();
  res.json({
    users: one("SELECT COUNT(*) AS n FROM users WHERE role = 'user'").n,
    revenue: one("SELECT COALESCE(SUM(amount),0) AS n FROM transactions WHERE type = 'purchase' AND status = 'successful'").n,
    purchases: one("SELECT COUNT(*) AS n FROM transactions WHERE type = 'purchase' AND status = 'successful'").n,
    pending: one("SELECT COUNT(*) AS n FROM transactions WHERE status = 'pending' AND type = 'purchase'").n,
    wallets: one("SELECT COALESCE(SUM(wallet_balance),0) AS n FROM users").n,
  });
});

router.get('/users', (req, res) => {
  res.json({ users: db.prepare('SELECT id, full_name, email, phone, wallet_balance, role, created_at FROM users ORDER BY id DESC LIMIT 1000').all() });
});

router.get('/transactions', (req, res) => {
  res.json({ rows: db.prepare(
    `SELECT t.id, t.type, t.network, t.plan_label, t.phone_number, t.amount, t.status, t.reference, t.note, t.created_at, u.email AS user_email
     FROM transactions t JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC, t.id DESC LIMIT 1000`).all() });
});

// Settle a purchase stuck in "pending" after checking with the provider
router.post('/transactions/:id/resolve', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const action = req.body.action;
  if (!['success', 'fail'].includes(action)) throw new AppError(400, 'Invalid action');
  const done = action === 'success' ? wallet.markSuccessful(id, 'Settled by admin') : wallet.refundPurchase(id, 'Failed - settled by admin');
  if (!done) throw new AppError(409, 'Only pending purchases can be settled');
  res.json({ message: action === 'success' ? 'Marked successful' : 'Marked failed and refunded' });
}));

router.post('/users/:id/wallet', wrap(async (req, res) => {
  const amount = Number(req.body.amount);
  const action = req.body.action;
  if (!['credit', 'debit'].includes(action)) throw new AppError(400, 'Choose credit or debit');
  if (!Number.isInteger(amount) || amount < 1 || amount > 1000000) throw new AppError(400, 'Enter a whole amount between ₦1 and ₦1,000,000');
  wallet.adminAdjust(Number(req.params.id), action, amount, clean(req.body.note).slice(0, 120));
  const { wallet_balance } = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(Number(req.params.id));
  res.json({ message: action === 'credit' ? 'Wallet credited' : 'Wallet debited', balance: wallet_balance });
}));

// ---- Data plans ----
function readPlan(body) {
  const p = {
    network: String(body.network || '').toUpperCase(),
    plan_name: clean(body.plan_name).slice(0, 60),
    size: clean(body.size).slice(0, 20),
    price: Number(body.price),
    validity: clean(body.validity).slice(0, 30),
    vendor_code: clean(body.vendor_code).slice(0, 80) || null,
    status: body.status === 'inactive' ? 'inactive' : 'active',
  };
  if (!NETWORKS.includes(p.network)) throw new AppError(400, 'Choose a network');
  if (!p.plan_name || !p.size || !p.validity) throw new AppError(400, 'Plan name, size and validity are required');
  if (!Number.isInteger(p.price) || p.price < 1 || p.price > 1000000) throw new AppError(400, 'Price must be a whole number of naira');
  return p;
}

router.get('/plans', (req, res) => {
  res.json({ plans: db.prepare('SELECT * FROM data_plans ORDER BY network, price').all() });
});

router.post('/plans', (req, res) => {
  const p = readPlan(req.body);
  const id = db.prepare('INSERT INTO data_plans (network, plan_name, size, price, validity, vendor_code, status) VALUES (@network,@plan_name,@size,@price,@validity,@vendor_code,@status)').run(p).lastInsertRowid;
  res.status(201).json({ id });
});

router.put('/plans/:id', (req, res) => {
  const p = readPlan(req.body);
  const r = db.prepare('UPDATE data_plans SET network=@network, plan_name=@plan_name, size=@size, price=@price, validity=@validity, vendor_code=@vendor_code, status=@status WHERE id=@id')
    .run({ ...p, id: Number(req.params.id) });
  if (!r.changes) throw new AppError(404, 'Plan not found');
  res.json({ ok: true });
});

router.delete('/plans/:id', (req, res) => {
  const r = db.prepare('DELETE FROM data_plans WHERE id = ?').run(Number(req.params.id));
  if (!r.changes) throw new AppError(404, 'Plan not found');
  res.json({ ok: true });
});

module.exports = router;
