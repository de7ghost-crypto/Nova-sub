# Nova Sub

Wallet-based mobile data vending app: sign up, fund a wallet (Paystack), buy MTN / Airtel / Glo / 9mobile data (VTpass), admin panel.

**Stack:** Node.js + Express, SQLite (better-sqlite3), plain HTML/CSS/JS front end (no build step), JWT in an httpOnly cookie, bcrypt password hashing.

```
nova-sub/
  db/schema.sql            tables, relationships, indexes
  scripts/seed.js          creates the admin account + sample plans
  src/server.js            app setup, security headers, rate limits
  src/db.js  src/config.js
  src/middleware/auth.js   JWT cookie auth, requireAuth / requireAdmin
  src/services/wallet.js   ALL money movement (DB transactions live here)
  src/services/paystack.js src/services/vtpass.js
  src/routes/              auth, wallet, data, transactions, profile, admin
  public/                  pages (*.html), css/style.css, js/app.js
```

## 1. Run it locally

Requires Node.js 20 or newer.

```bash
cd nova-sub
npm install
cp .env.example .env        # then edit .env (see below)
npm run seed                # creates admin + sample plans
npm run dev                 # http://localhost:3000
```

In `.env`, at minimum set `JWT_SECRET` (generate one with
`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) and the `ADMIN_*` values, then run `npm run seed`.
Log in as the admin at `/login.html` and you land on the admin dashboard.

### Built-in test modes (no accounts needed)
If the Paystack / VTpass keys in `.env` are blank and `NODE_ENV` is not `production`:
- **Funding** skips Paystack and credits the wallet on the test confirmation page.
- **Data delivery** uses a mock vendor: it succeeds, except phone numbers ending in `00`, which simulate a failed delivery so you can watch the automatic refund.

The server prints which mode it is in when it starts. In production these fallbacks are disabled.

## 2. Go live with real payments and delivery

**Paystack (funding)**
1. Put your secret key in `PAYSTACK_SECRET_KEY` (use a `sk_test_...` key first).
2. In the Paystack dashboard set the webhook URL to `https://YOUR-DOMAIN/api/wallet/webhook`.
3. Set `APP_URL` to your public https URL (Paystack sends users back to `APP_URL/fund-callback.html`).

Wallets are credited only after the server confirms the payment with Paystack (callback verify, or the signed webhook), and each payment can be credited only once.

**VTpass (delivery)**
1. Set `VTPASS_API_KEY`, `VTPASS_SECRET_KEY`, and `VTPASS_BASE_URL` (sandbox `https://sandbox.vtpass.com/api`, live `https://vtpass.com/api`).
2. For every plan, open Admin > Data plans and fill in **Vendor code** with the matching VTpass `variation_code` (copy it from VTpass's data variations list for that network). Plans without one cannot be bought in live mode.
3. Set each plan's **price** above your VTpass cost so you make a margin.

Using a different provider (Gladtidings etc.)? Only `src/services/vtpass.js` changes. Keep its return shape: `{ status: 'successful' | 'failed' | 'pending', message }`.

## 3. How a purchase works

1. One database transaction deducts the price (`UPDATE ... WHERE wallet_balance >= price`) and inserts a **pending** transaction. If the balance is too low nothing happens, and the schema also has `CHECK (wallet_balance >= 0)` as a second guard.
2. The provider is called.
3. **Delivered** -> marked successful. **Definitely failed** -> marked failed and the wallet is refunded in one transaction (a purchase can only be settled once, so a refund can never be applied twice).
4. **Unknown** (timeout, still processing) -> stays **pending** and is *not* refunded automatically, because the data may really have been delivered. Check with the provider, then use **Delivered** or **Refund** on the Admin > Transactions tab.

## 4. Security measures included
- bcrypt (cost 12) password hashes; login timing is equalised for unknown users; generic login error message.
- JWT in an httpOnly, SameSite=Lax cookie (Secure in production). Every dashboard/API route re-checks the user in the database; admin routes also require `role = 'admin'`.
- All SQL uses parameterised statements. Input is validated server-side and the UI escapes everything it renders. A strict Content-Security-Policy (no inline scripts) is set with Helmet.
- Rate limiting on login, signup, forgot/reset and the API overall. JSON body size limit.
- Secrets only in environment variables (`.env` is git-ignored).
- Paystack webhook signature (HMAC-SHA512) is verified with a constant-time compare.

## 5. Known gaps to close before launch
- **Password reset email is not wired up.** The reset link is printed in the server console. Add an email provider in `src/routes/auth.js` (search for `TODO`).
- Add a scheduled job that re-queries VTpass for pending purchases if you expect many of them.
- SQLite is perfect for starting out (one server, a persistent disk, regular file backups). If you outgrow it, move to PostgreSQL; the SQL is plain and confined to `src/`.
- Check the regulatory/KYC and terms-of-service requirements that apply to holding customer wallet balances in your country.

## 6. Deployment notes

**Render (easiest)**
1. Push the project to GitHub. Create a **Web Service** from the repo: build command `npm install`, start command `npm start`.
2. Add a **Persistent Disk** (e.g. mounted at `/var/data`). Without one, SQLite data is wiped on every deploy.
3. Environment variables: `NODE_ENV=production`, `JWT_SECRET`, `APP_URL` (your https URL), `DB_PATH=/var/data/novasub.db`, `ADMIN_*`, Paystack and VTpass keys.
4. After the first deploy open the service Shell and run `npm run seed`. Then change the admin password from Profile.
5. Set the Paystack webhook URL (section 2).

**Vercel** is not a good fit as-is: it is serverless with no persistent disk, so SQLite will not work. You would need to switch the database to a hosted PostgreSQL and adapt the Express app to serverless functions. Use Render, Railway, Fly.io, or a VPS instead.

**Shared hosting (cPanel)** works only if it offers "Setup Node.js App" (Node 20+). Upload the folder, set the startup file to `src/server.js`, add the environment variables there, run `npm install` from the panel, and run `npm run seed` once. Keep the database file outside the public web folder.

**VPS:** run with `pm2 start src/server.js --name novasub`, put Nginx in front for HTTPS (Let's Encrypt), and back up the `.db` file daily.
