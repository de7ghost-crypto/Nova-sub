const router = require('express').Router();
const db = require('../db');
const { AppError, wrap } = require('../utils/errors');
const { requireAuth } = require('../middleware/auth');
const { paystackLive, isProd, appUrl } = require('../config');
const paystack = require('../services/paystack');
const { makeRef, creditFunding } = require('../services/wallet');

// Start a funding payment
router.post('/fund', requireAuth, wrap(async (req, res) => {
  const amount = Number(req.body.amount);
  if (!Number.isInteger(amount) || amount < 100 || amount > 500000)
    throw new AppError(400, 'Enter a whole amount between ₦100 and ₦500,000');
  if (!paystackLive && isProd) throw new AppError(503, 'Payments are not set up yet');

  const reference = makeRef('FND');
  db.prepare("INSERT INTO transactions (user_id, type, amount, status, reference) VALUES (?, 'funding', ?, 'pending', ?)")
    .run(req.user.id, amount, reference);

  if (!paystackLive) return res.json({ reference, url: `/fund-callback.html?reference=${reference}&mock=1` }); // dev test mode

  try {
    const url = await paystack.initialize({ email: req.user.email, amount, reference, callbackUrl: `${appUrl}/fund-callback.html` });
    res.json({ reference, url });
  } catch (e) {
    console.error('[paystack init]', e.message);
    db.prepare("UPDATE transactions SET status = 'failed', note = 'Could not start payment' WHERE reference = ?").run(reference);
    throw new AppError(502, 'Could not start the payment. Please try again.');
  }
}));

// The browser lands here after paying. We never trust the browser: we ask Paystack.
router.get('/verify', requireAuth, wrap(async (req, res) => {
  const reference = String(req.query.reference || '');
  const tx = db.prepare("SELECT * FROM transactions WHERE reference = ? AND user_id = ? AND type = 'funding'").get(reference, req.user.id);
  if (!tx) throw new AppError(404, 'Payment not found');

  if (tx.status === 'pending') {
    if (!paystackLive) {
      if (isProd) throw new AppError(503, 'Payments are not set up yet');
      creditFunding(reference); // dev test mode: pretend the payment succeeded
    } else {
      const d = await paystack.verify(reference);
      if (d.status === 'success') {
        if (d.amount === tx.amount * 100) creditFunding(reference);
        else db.prepare("UPDATE transactions SET status = 'failed', note = 'Amount mismatch' WHERE id = ? AND status = 'pending'").run(tx.id);
      } else if (d.status === 'failed' || d.status === 'reversed') {
        db.prepare("UPDATE transactions SET status = 'failed', note = 'Payment failed' WHERE id = ? AND status = 'pending'").run(tx.id);
      }
    }
  }
  const fresh = db.prepare('SELECT status, amount FROM transactions WHERE id = ?').get(tx.id);
  const { wallet_balance } = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(req.user.id);
  res.json({ status: fresh.status, amount: fresh.amount, balance: wallet_balance });
}));

// Paystack server-to-server webhook (set the URL in your Paystack dashboard): /api/wallet/webhook
router.post('/webhook', (req, res) => {
  if (!paystackLive) return res.sendStatus(404);
  if (!paystack.validSignature(req.rawBody, req.get('x-paystack-signature'))) return res.sendStatus(401);
  const ev = req.body;
  if (ev?.event === 'charge.success') {
    const tx = db.prepare("SELECT * FROM transactions WHERE reference = ? AND type = 'funding'").get(String(ev.data?.reference || ''));
    if (tx && ev.data.amount === tx.amount * 100) creditFunding(tx.reference);
  }
  res.sendStatus(200);
});

module.exports = router;
