// All money movement lives here. Every function that changes a balance runs inside a
// SQLite transaction, and every balance change is guarded by a conditional UPDATE, so a
// balance can never go below zero and the same payment/refund can never be applied twice.
const crypto = require('crypto');
const db = require('../db');
const { AppError } = require('../utils/errors');

const rand = (n) => crypto.randomBytes(n).toString('hex').toUpperCase();
const makeRef = (prefix) => `${prefix}${Date.now().toString(36).toUpperCase()}${rand(3)}`;

// VTpass requires request_id to start with the current Lagos time as YYYYMMDDHHmm (>= 12 chars)
function vendorRequestId() {
  const lagos = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // Lagos is UTC+1, no DST
  return lagos.replace(/[-:T]/g, '').slice(0, 12) + 'NS' + rand(5);
}

// Step 1 of a purchase: take the money and record a pending transaction - atomically.
const reservePurchase = db.transaction((userId, plan, phone, reference) => {
  const r = db.prepare(
    'UPDATE users SET wallet_balance = wallet_balance - ? WHERE id = ? AND wallet_balance >= ?'
  ).run(plan.price, userId, plan.price);
  if (r.changes === 0) throw new AppError(402, 'Your wallet balance is too low for this plan. Fund your wallet and try again.');
  return db.prepare(
    `INSERT INTO transactions (user_id, type, network, plan_id, plan_label, phone_number, amount, status, reference)
     VALUES (?, 'purchase', ?, ?, ?, ?, ?, 'pending', ?)`
  ).run(userId, plan.network, plan.id, `${plan.plan_name} (${plan.size})`, phone, plan.price, reference).lastInsertRowid;
});

// Only a PENDING purchase can be settled, and only once.
const markSuccessful = (txId, note) =>
  db.prepare("UPDATE transactions SET status = 'successful', note = ? WHERE id = ? AND type = 'purchase' AND status = 'pending'")
    .run(note || null, txId).changes === 1;

const refundPurchase = db.transaction((txId, note) => {
  const tx = db.prepare("SELECT * FROM transactions WHERE id = ? AND type = 'purchase' AND status = 'pending'").get(txId);
  if (!tx) return false;
  db.prepare("UPDATE transactions SET status = 'failed', note = ? WHERE id = ?").run(note || 'Delivery failed', txId);
  db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?').run(tx.amount, tx.user_id);
  return true;
});

// Credits a funding transaction exactly once (safe if the callback and the webhook both fire).
const creditFunding = db.transaction((reference) => {
  const tx = db.prepare("SELECT * FROM transactions WHERE reference = ? AND type = 'funding' AND status = 'pending'").get(reference);
  if (!tx) return false;
  db.prepare("UPDATE transactions SET status = 'successful' WHERE id = ?").run(tx.id);
  db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?').run(tx.amount, tx.user_id);
  return true;
});

const adminAdjust = db.transaction((userId, action, amount, note) => {
  if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(userId)) throw new AppError(404, 'User not found');
  const ref = makeRef('ADM');
  if (action === 'credit') {
    db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?').run(amount, userId);
    db.prepare("INSERT INTO transactions (user_id, type, amount, status, reference, note) VALUES (?, 'funding', ?, 'successful', ?, ?)")
      .run(userId, amount, ref, note || 'Admin credit');
  } else {
    const r = db.prepare('UPDATE users SET wallet_balance = wallet_balance - ? WHERE id = ? AND wallet_balance >= ?').run(amount, userId, amount);
    if (r.changes === 0) throw new AppError(400, "The user's balance is lower than the amount you want to deduct");
    db.prepare("INSERT INTO transactions (user_id, type, amount, status, reference, note) VALUES (?, 'adjustment', ?, 'successful', ?, ?)")
      .run(userId, amount, ref, note || 'Admin deduction');
  }
});

module.exports = {
  makeRef, vendorRequestId, reservePurchase, markSuccessful, refundPurchase,
  creditFunding: (ref) => creditFunding.immediate(ref),
  adminAdjust: (...a) => adminAdjust.immediate(...a),
};
