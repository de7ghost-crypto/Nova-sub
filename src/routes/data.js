const router = require('express').Router();
const db = require('../db');
const { AppError, wrap } = require('../utils/errors');
const { requireAuth } = require('../middleware/auth');
const { vtpassLive, isProd } = require('../config');
const { PHONE_RE, NETWORKS, normPhone } = require('../utils/validate');
const vtpass = require('../services/vtpass');
const wallet = require('../services/wallet');

// Active plans (public: the landing page and buy page both use it)
router.get('/plans', (req, res) => {
  const network = String(req.query.network || '').toUpperCase();
  const rows = NETWORKS.includes(network)
    ? db.prepare("SELECT id, network, plan_name, size, price, validity FROM data_plans WHERE network = ? AND status = 'active' ORDER BY price").all(network)
    : db.prepare("SELECT id, network, plan_name, size, price, validity FROM data_plans WHERE status = 'active' ORDER BY network, price").all();
  res.json({ plans: rows });
});

router.post('/purchase', requireAuth, wrap(async (req, res) => {
  const planId = Number(req.body.plan_id);
  const phone = normPhone(req.body.phone);
  if (!Number.isInteger(planId)) throw new AppError(400, 'Choose a data plan');
  if (!PHONE_RE.test(phone)) throw new AppError(400, 'Enter a valid Nigerian phone number', { phone: 'Enter a valid Nigerian number, e.g. 08031234567' });

  const plan = db.prepare("SELECT * FROM data_plans WHERE id = ? AND status = 'active'").get(planId);
  if (!plan) throw new AppError(404, 'That plan is no longer available');
  if (!vtpassLive && isProd) throw new AppError(503, 'Data delivery is not set up yet');
  if (vtpassLive && !plan.vendor_code) throw new AppError(503, 'This plan is temporarily unavailable. Please pick another.');

  const reference = wallet.vendorRequestId();
  const txId = wallet.reservePurchase(req.user.id, plan, phone, reference); // debit + pending record, atomically (throws 402 if broke)

  const result = await vtpass.buyData({
    network: plan.network, vendorCode: plan.vendor_code, phone, amount: plan.price, requestId: reference,
  });

  let message;
  if (result.status === 'successful') {
    wallet.markSuccessful(txId, result.message);
    message = `${plan.size} sent to ${phone}`;
  } else if (result.status === 'failed') {
    wallet.refundPurchase(txId, result.message);
    message = 'Delivery failed and your wallet has been refunded';
  } else {
    db.prepare('UPDATE transactions SET note = ? WHERE id = ?').run(result.message, txId);
    message = 'Your purchase is processing. Check Transactions for the final status';
  }
  const { wallet_balance } = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(req.user.id);
  const { status } = db.prepare('SELECT status FROM transactions WHERE id = ?').get(txId);
  res.json({ status, message, balance: wallet_balance, reference });
}));

module.exports = router;
