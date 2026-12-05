-- Nova Sub schema (SQLite). Amounts are whole naira stored as INTEGER (no float rounding bugs).
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name      TEXT    NOT NULL,
  email          TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  phone          TEXT    NOT NULL UNIQUE,
  password_hash  TEXT    NOT NULL,
  wallet_balance INTEGER NOT NULL DEFAULT 0 CHECK (wallet_balance >= 0),  -- DB itself refuses negative balances
  role           TEXT    NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  created_at     TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS data_plans (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  network     TEXT    NOT NULL CHECK (network IN ('MTN','AIRTEL','GLO','9MOBILE')),
  plan_name   TEXT    NOT NULL,
  size        TEXT    NOT NULL,
  price       INTEGER NOT NULL CHECK (price > 0),
  validity    TEXT    NOT NULL,
  vendor_code TEXT,                        -- the provider's variation/plan code (e.g. a VTpass variation_code)
  status      TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive'))
);
CREATE INDEX IF NOT EXISTS idx_plans_network_status ON data_plans(network, status);

CREATE TABLE IF NOT EXISTS transactions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type         TEXT    NOT NULL CHECK (type IN ('purchase','funding','adjustment')),
  network      TEXT,
  plan_id      INTEGER REFERENCES data_plans(id) ON DELETE SET NULL,
  plan_label   TEXT,                       -- snapshot, so history survives plan edits/deletes
  phone_number TEXT,
  amount       INTEGER NOT NULL CHECK (amount > 0),
  status       TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('successful','pending','failed')),
  reference    TEXT    NOT NULL UNIQUE,
  note         TEXT,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tx_user_created ON transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tx_status       ON transactions(status);
CREATE INDEX IF NOT EXISTS idx_tx_type_status  ON transactions(type, status);
CREATE INDEX IF NOT EXISTS idx_tx_plan         ON transactions(plan_id);

CREATE TABLE IF NOT EXISTS password_resets (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT    NOT NULL UNIQUE,
  expires_at TEXT    NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0
);
