-- Mustafa Petroleum Service: one database for login, dashboard (daily sale register) and credit-client billing.

-- ===== login =====
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL DEFAULT '',
  pw_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','viewer','dip')),
  active INTEGER NOT NULL DEFAULT 1,
  must_change INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  ip TEXT, ua TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE TABLE login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX idx_attempts ON login_attempts(key, ts);

-- ===== settings + change counter (the dashboard refreshes itself when "version" changes) =====
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
INSERT INTO settings (k, v) VALUES ('capacity', '{"Petrol":10000,"Diesel":10000}'), ('version', '1'), ('register_info', '{}');

-- ===== daily sale register (was Daily_Sale_Register.xlsx). src = 'excel' (uploaded) or 'web' (typed in the app) =====
CREATE TABLE sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  src TEXT NOT NULL DEFAULT 'web' CHECK (src IN ('excel','web')),
  dkey TEXT NOT NULL, shift TEXT NOT NULL DEFAULT '', fuel TEXT NOT NULL CHECK (fuel IN ('Petrol','Diesel')),
  lit REAL NOT NULL DEFAULT 0, amt REAL NOT NULL DEFAULT 0,
  exp REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, owner REAL NOT NULL DEFAULT 0, comp REAL NOT NULL DEFAULT 0,
  cashcr REAL NOT NULL DEFAULT 0, oil REAL NOT NULL DEFAULT 0, racc REAL NOT NULL DEFAULT 0, rcash REAL NOT NULL DEFAULT 0,
  added_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_sales_d ON sales(dkey);
CREATE TABLE purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  src TEXT NOT NULL DEFAULT 'web' CHECK (src IN ('excel','web')),
  dkey TEXT NOT NULL, fuel TEXT NOT NULL CHECK (fuel IN ('Petrol','Diesel')),
  qty REAL NOT NULL DEFAULT 0, rate REAL NOT NULL DEFAULT 0, cost REAL NOT NULL DEFAULT 0, paid REAL, due REAL,
  supplier TEXT NOT NULL DEFAULT '', invoice TEXT NOT NULL DEFAULT '', remarks TEXT NOT NULL DEFAULT '',
  opening INTEGER NOT NULL DEFAULT 0,
  added_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_purch_d ON purchases(dkey);
CREATE TABLE dips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  src TEXT NOT NULL DEFAULT 'web' CHECK (src IN ('excel','web')),
  dkey TEXT NOT NULL, timing TEXT NOT NULL DEFAULT '',
  petrol_dip REAL, petrol_stock REAL, diesel_dip REAL, diesel_stock REAL,
  added_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_dips_d ON dips(dkey);
CREATE TABLE adjustments (            -- other income / deductions typed on the Profit page
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dkey TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('income','deduction')),
  category TEXT NOT NULL, amount REAL NOT NULL, note TEXT NOT NULL DEFAULT '',
  added_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE fifo_ref (               -- "FIFO Daily Summary" sheet, only used to cross-check the app's own FIFO
  dkey TEXT NOT NULL, pl REAL, pa REAL, pc REAL, dl REAL, da REAL, dc REAL
);
CREATE TABLE renovation (             -- "Renovation Cost" sheet of Mustafa_Petroleum.xlsx
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dkey TEXT NOT NULL, category TEXT NOT NULL, amount REAL NOT NULL,
  method TEXT NOT NULL DEFAULT 'Not stated', remark TEXT NOT NULL DEFAULT ''
);

-- ===== credit clients + billing (was Credit_Clients.xlsx) =====
CREATE TABLE clients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT NOT NULL DEFAULT '',
  opening_balance REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  sheet_name TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  tx_date TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  fuel_amount REAL NOT NULL DEFAULT 0,
  payment REAL NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'app' CHECK (source IN ('app','excel')),
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_tx_client ON transactions(client_id, tx_date);
CREATE INDEX idx_tx_date ON transactions(tx_date);
CREATE TABLE bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  bill_date TEXT NOT NULL, period_start TEXT NOT NULL, period_end TEXT NOT NULL,
  previous_balance REAL NOT NULL, total_fuel REAL NOT NULL, total_payments REAL NOT NULL, closing_balance REAL NOT NULL,
  snapshot TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_bills_client ON bills(client_id, period_end);

-- ===== logs =====
CREATE TABLE sync_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  kind TEXT NOT NULL DEFAULT 'clients',     -- 'clients' | 'register' | 'renovation'
  username TEXT, filename TEXT, summary TEXT
);
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  username TEXT, action TEXT NOT NULL, detail TEXT
);
