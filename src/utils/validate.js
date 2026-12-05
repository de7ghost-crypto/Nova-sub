const PHONE_RE = /^0[789][01]\d{8}$/;                 // Nigerian mobile numbers, e.g. 08031234567
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const NETWORKS = ['MTN', 'AIRTEL', 'GLO', '9MOBILE'];

// Trim, collapse whitespace and strip angle brackets (defence in depth; output is also escaped in the UI)
const clean = (s) => String(s ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();

function normPhone(p) {
  let s = String(p ?? '').replace(/[\s-]/g, '');
  if (s.startsWith('+234')) s = '0' + s.slice(4);
  else if (s.startsWith('234') && s.length === 13) s = '0' + s.slice(3);
  return s;
}

function passwordError(p) {
  if (typeof p !== 'string' || p.length < 8) return 'Use at least 8 characters';
  if (p.length > 72) return 'Use 72 characters or fewer';
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Include at least one letter and one number';
  return null;
}

module.exports = { PHONE_RE, EMAIL_RE, NETWORKS, clean, normPhone, passwordError };
