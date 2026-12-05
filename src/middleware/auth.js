const jwt = require('jsonwebtoken');
const db = require('../db');
const { jwtSecret, isProd } = require('../config');
const { AppError } = require('../utils/errors');

const COOKIE = 'novasub_token';

function issueSession(res, userId) {
  const token = jwt.sign({ sub: userId }, jwtSecret, { expiresIn: '7d', algorithm: 'HS256' });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: 7 * 24 * 3600 * 1000 });
}
const clearSession = (res) => res.clearCookie(COOKIE);

function requireAuth(req, res, next) {
  const token = req.cookies[COOKIE];
  if (!token) return next(new AppError(401, 'Please log in to continue'));
  try {
    const { sub } = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
    const user = db.prepare(
      'SELECT id, full_name, email, phone, wallet_balance, role, created_at FROM users WHERE id = ?'
    ).get(sub);
    if (!user) throw new Error('no user');
    req.user = user;
    next();
  } catch {
    next(new AppError(401, 'Your session has expired. Please log in again'));
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return next(new AppError(403, 'Admins only'));
  next();
}

module.exports = { issueSession, clearSession, requireAuth, requireAdmin };
