require('dotenv').config();
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const { AppError } = require('./utils/errors');
const { isProd, paystackLive, vtpassLive } = require('./config');
require('./db');

const app = express();
app.set('trust proxy', 1); // behind Render/Nginx etc. so rate limiting sees the real IP

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"], formAction: ["'self'"],
      frameAncestors: ["'none'"], objectSrc: ["'none'"],
    },
  },
}));
app.use(express.json({ limit: '10kb', verify: (req, res, buf) => { req.rawBody = buf; } })); // rawBody is needed for the Paystack webhook signature
app.use(cookieParser());

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 25, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Please wait a few minutes and try again.' } });
const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Slow down a little.' } });
app.use('/api', apiLimiter);
app.use(['/api/auth/login', '/api/auth/signup', '/api/auth/forgot', '/api/auth/reset'], authLimiter);

app.use('/api/auth', require('./routes/auth'));
app.use('/api/wallet', require('./routes/wallet'));
app.use('/api/data', require('./routes/data'));
app.use('/api/transactions', require('./routes/transactions'));
app.use('/api/profile', require('./routes/profile'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));
console.log('Serving static files from:', path.join(__dirname, '..', 'public'));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof AppError) return res.status(err.status).json({ error: err.message, fields: err.fields });
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') return res.status(400).json({ error: 'Invalid request' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`Nova Sub running on http://localhost:${port}`);
  console.log(`  Funding: ${paystackLive ? 'Paystack' : 'TEST MODE (no real payment)'}`);
  console.log(`  Vending: ${vtpassLive ? 'VTpass' : 'MOCK MODE (numbers ending in 00 fail)'}`);
  if (isProd && (!paystackLive || !vtpassLive)) console.warn('[warn] Production without Paystack/VTpass keys: funding and purchases are disabled.');
});
