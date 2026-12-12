// SQLite handle + schema. better-sqlite3 is synchronous — reset is atomic and fast.
const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.CLAIMDESK_DB || path.join(__dirname, '..', '..', 'data', 'claimdesk.db');

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS policies (
  policy_no TEXT PRIMARY KEY, holder_name TEXT, city TEXT, make_model TEXT,
  reg_no TEXT, first_registration_date TEXT, idv_inr INTEGER,
  start_date TEXT, end_date TEXT, zero_dep_addon INTEGER,
  ncb_percent INTEGER, base_od_premium_inr INTEGER
);
CREATE TABLE IF NOT EXISTS garages (
  garage_id TEXT PRIMARY KEY, name TEXT, city TEXT, network INTEGER
);
CREATE TABLE IF NOT EXISTS claims (
  claim_id TEXT PRIMARY KEY, policy_no TEXT, claim_type TEXT,
  incident_date TEXT, reported_at TEXT, garage_id TEXT, description TEXT,
  declarations TEXT, documents_submitted TEXT, estimate TEXT,
  status TEXT, status_updated_at TEXT,
  reminders_sent INTEGER DEFAULT 0, last_reminder_at TEXT,
  estimated_payable_inr INTEGER, customer_pays_inr INTEGER, gross_estimate_inr INTEGER,
  ncb_at_stake_inr INTEGER, last_decision TEXT, approved_amount_inr INTEGER,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT, claim_id TEXT, template TEXT,
  audience TEXT, payload TEXT, created_at TEXT
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, claim_id TEXT, actor TEXT,
  action TEXT, from_status TEXT, to_status TEXT, rule TEXT,
  detail TEXT, at TEXT
);
CREATE TABLE IF NOT EXISTS agent_proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, claim_id TEXT,
  tool_calls TEXT, recommendation TEXT, reasons TEXT,
  clause_refs TEXT, draft_message TEXT, status TEXT, created_at TEXT
);
`);

module.exports = db;
