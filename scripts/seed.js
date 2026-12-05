require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('../src/db');

// --- Admin account ---
const email = (process.env.ADMIN_EMAIL || 'admin@example.com').toLowerCase();
if (!db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
  db.prepare("INSERT INTO users (full_name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'admin')").run(
    process.env.ADMIN_NAME || 'Nova Admin', email, process.env.ADMIN_PHONE || '08000000000',
    bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'ChangeThis123', 12)
  );
  console.log(`Admin created: ${email}`);
} else console.log('Admin already exists');

// --- Sample plans (prices are examples; edit them in the admin panel) ---
// vendor_code is the provider's own plan code. Leave empty for the dev mock; in live mode set the real
// VTpass variation_code for each plan in the admin panel (plans without one cannot be bought).
if (db.prepare('SELECT COUNT(*) AS n FROM data_plans').get().n === 0) {
  const plans = [
    ['MTN', 'Daily', '1GB', 350, '1 day'], ['MTN', 'Monthly', '2GB', 1100, '30 days'], ['MTN', 'Monthly', '5GB', 2500, '30 days'],
    ['AIRTEL', 'Weekly', '1GB', 500, '7 days'], ['AIRTEL', 'Monthly', '2GB', 1200, '30 days'], ['AIRTEL', 'Monthly', '5GB', 2600, '30 days'],
    ['GLO', 'Weekly', '1GB', 400, '7 days'], ['GLO', 'Monthly', '2GB', 950, '30 days'], ['GLO', 'Monthly', '5GB', 2200, '30 days'],
    ['9MOBILE', 'Weekly', '1GB', 450, '7 days'], ['9MOBILE', 'Monthly', '2GB', 1000, '30 days'], ['9MOBILE', 'Monthly', '5GB', 2300, '30 days'],
  ];
  const ins = db.prepare('INSERT INTO data_plans (network, plan_name, size, price, validity) VALUES (?, ?, ?, ?, ?)');
  db.transaction(() => plans.forEach((p) => ins.run(...p)))();
  console.log(`Seeded ${plans.length} sample plans`);
}
