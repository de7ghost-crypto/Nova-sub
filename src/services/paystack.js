const crypto = require('crypto');
const BASE = 'https://api.paystack.co';
const headers = () => ({ Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`, 'Content-Type': 'application/json' });

async function initialize({ email, amount, reference, callbackUrl }) {
  const r = await fetch(`${BASE}/transaction/initialize`, {
    method: 'POST', headers: headers(), signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ email, amount: amount * 100, reference, callback_url: callbackUrl }), // Paystack uses kobo
  });
  const j = await r.json();
  if (!r.ok || !j.status) throw new Error(j.message || 'Paystack initialize failed');
  return j.data.authorization_url;
}

async function verify(reference) {
  const r = await fetch(`${BASE}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: headers(), signal: AbortSignal.timeout(15000),
  });
  const j = await r.json();
  if (!r.ok || !j.status) throw new Error(j.message || 'Paystack verify failed');
  return j.data; // { status, amount (kobo), ... }
}

function validSignature(rawBody, signature) {
  if (!rawBody || !signature) return false;
  const hash = Buffer.from(crypto.createHmac('sha512', process.env.PAYSTACK_SECRET_KEY).update(rawBody).digest('hex'));
  const sig = Buffer.from(String(signature));
  return hash.length === sig.length && crypto.timingSafeEqual(hash, sig);
}

module.exports = { initialize, verify, validSignature };
