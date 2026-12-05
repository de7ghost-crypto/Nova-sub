const crypto = require('crypto');
const isProd = process.env.NODE_ENV === 'production';

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret === 'change-me') {
  if (isProd) throw new Error('Set a strong JWT_SECRET in your environment before running in production.');
  jwtSecret = crypto.randomBytes(32).toString('hex');
  console.warn('[warn] JWT_SECRET not set - using a temporary one (logins reset on every restart).');
}

module.exports = {
  isProd,
  jwtSecret,
  appUrl: process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`,
  // When keys are missing (development only) the app falls back to safe test modes.
  paystackLive: !!process.env.PAYSTACK_SECRET_KEY,
  vtpassLive: !!(process.env.VTPASS_API_KEY && process.env.VTPASS_SECRET_KEY),
  vtpassBase: process.env.VTPASS_BASE_URL || 'https://sandbox.vtpass.com/api',
};
