// Services: all DB access lives here. Controllers orchestrate; engine stays pure.
const db = require('../db');
const { read } = require('../db/seed');
const { evaluate } = require('../engine/evaluate');

const rowToClaim = (r) => ({
  ...r,
  declarations: JSON.parse(r.declarations || '{}'),
  documents_submitted: JSON.parse(r.documents_submitted || '[]'),
  estimate: JSON.parse(r.estimate || '[]'),
  last_decision: JSON.parse(r.last_decision || 'null'),
  zero_dep: undefined,
});

// ---- policies / garages ----
const getPolicy = (policyNo) => {
  const r = db.prepare('SELECT * FROM policies WHERE policy_no = ?').get(policyNo);
  if (!r) return null;
  return { ...r, vehicle: { make_model: r.make_model, reg_no: r.reg_no, first_registration_date: r.first_registration_date } };
};
const getGarage = (id) => {
  const r = db.prepare('SELECT * FROM garages WHERE garage_id = ?').get(id);
  return r ? { ...r, network: !!r.network } : null;
};
const listGarages = () => db.prepare('SELECT * FROM garages').all().map((g) => ({ ...g, network: !!g.network }));

// ---- claims ----
const getClaim = (id) => {
  const r = db.prepare('SELECT * FROM claims WHERE claim_id = ?').get(id);
  return r ? rowToClaim(r) : null;
};
const historyForPolicy = (policyNo) =>
  db.prepare('SELECT claim_id, policy_no, status, incident_date FROM claims WHERE policy_no = ?').all(policyNo);

const insertClaim = db.prepare(`INSERT INTO claims (
  claim_id,policy_no,claim_type,incident_date,reported_at,garage_id,description,
  declarations,documents_submitted,estimate,status,status_updated_at,
  reminders_sent,last_reminder_at,estimated_payable_inr,customer_pays_inr,
  gross_estimate_inr,ncb_at_stake_inr,last_decision,approved_amount_inr,created_at
) VALUES (
  @claim_id,@policy_no,@claim_type,@incident_date,@reported_at,@garage_id,@description,
  @declarations,@documents_submitted,@estimate,@status,@status_updated_at,
  0,NULL,@estimated_payable_inr,@customer_pays_inr,@gross_estimate_inr,@ncb_at_stake_inr,
  @last_decision,NULL,@created_at
)`);

const updateClaimStatus = db.prepare('UPDATE claims SET status = ?, status_updated_at = ?, approved_amount_inr = ? WHERE claim_id = ?');
const updateClaimDocs = db.prepare('UPDATE claims SET documents_submitted = ?, status = ?, status_updated_at = ?, estimated_payable_inr = ?, customer_pays_inr = ?, gross_estimate_inr = ?, ncb_at_stake_inr = ?, last_decision = ? WHERE claim_id = ?');

const nextClaimId = () => {
  const r = db.prepare("SELECT MAX(CAST(SUBSTR(claim_id,4) AS INTEGER)) n FROM claims WHERE claim_id LIKE 'CL-%'").get();
  return `CL-${String((r?.n || 100) + 1).padStart(4, '0')}`;
};

const listClaims = (filters = {}) => {
  let sql = 'SELECT * FROM claims';
  const where = []; const params = [];
  if (filters.policy_no) { where.push('policy_no = ?'); params.push(filters.policy_no); }
  if (filters.status) { where.push('status = ?'); params.push(filters.status); }
  if (where.length) sql += ' WHERE ' + where.join(' AND ');
  const sortMap = {
    newest: 'created_at DESC', oldest_update: 'status_updated_at ASC',
    payout: 'estimated_payable_inr DESC', incident: 'incident_date DESC',
  };
  sql += ' ORDER BY ' + (sortMap[filters.sort] || 'status_updated_at ASC');
  return db.prepare(sql).all(...params).map(rowToClaim).map((c) => {
    // seed claims carry no cached engine output — recompute fresh for display
    if (!c.estimated_payable_inr && c.claim_type) {
      try {
        const d = runEngine(c);
        c.estimated_payable_inr = d.estimatedPayableInr;
        c.customer_pays_inr = d.customerPaysInr;
      } catch {}
    }
    return c;
  });
};

// ---- notifications (outbox) ----
const addNotification = db.prepare('INSERT INTO notifications (claim_id, template, audience, payload, created_at) VALUES (?,?,?,?,?)');
const listNotifications = (claimId) =>
  db.prepare('SELECT * FROM notifications WHERE claim_id = ? ORDER BY id').all(claimId);
const listAllNotifications = () => db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 200').all();

// ---- audit ----
const addAudit = db.prepare('INSERT INTO audit_log (claim_id, actor, action, from_status, to_status, rule, detail, at) VALUES (?,?,?,?,?,?,?,?)');
const listAudit = (claimId) => db.prepare('SELECT * FROM audit_log WHERE claim_id = ? ORDER BY id').all(claimId);

// ---- engine wrapper (fetches context, runs pure evaluate) ----
function runEngine(claim) {
  const policy = getPolicy(claim.policy_no);
  const garage = getGarage(claim.garage_id);
  const history = historyForPolicy(claim.policy_no);
  return evaluate(claim, policy, garage, history);
}

const openClaims = () =>
  db.prepare("SELECT claim_id, status, status_updated_at, reminders_sent, last_reminder_at FROM claims WHERE status IN ('DOCS_PENDING','MANUAL_REVIEW','SENIOR_REVIEW','CUSTOMER_CONFIRMATION_PENDING')").all();

module.exports = {
  db,
  getPolicy, getGarage, listGarages, getClaim, historyForPolicy, insertClaim,
  updateClaimStatus, updateClaimDocs, nextClaimId, listClaims,
  addNotification, listNotifications, listAllNotifications,
  addAudit, listAudit, runEngine, openClaims, read,
};
