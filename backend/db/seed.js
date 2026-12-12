// Seed + reset. Reset drops claims/notifications/audit and re-inserts seed_claims.json
// exactly; policies/garages are static reference data.
const fs = require('fs');
const path = require('path');
const db = require('./index');

const DATA = path.join(__dirname, '..', '..', 'data');
const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));

const insPolicy = db.prepare(`INSERT OR REPLACE INTO policies VALUES
  (@policy_no,@holder_first_name,@city,@make_model,@reg_no,@first_registration_date,
   @idv_inr,@start_date,@end_date,@zero_dep_addon,@ncb_percent,@base_od_premium_inr)`);

const insGarage = db.prepare('INSERT OR REPLACE INTO garages VALUES (@garage_id,@name,@city,@network)');

const insClaim = db.prepare(`INSERT INTO claims (
  claim_id,policy_no,claim_type,incident_date,reported_at,garage_id,description,
  declarations,documents_submitted,estimate,status,status_updated_at,
  reminders_sent,last_reminder_at,estimated_payable_inr,customer_pays_inr,
  gross_estimate_inr,ncb_at_stake_inr,last_decision,approved_amount_inr,created_at
) VALUES (
  @claim_id,@policy_no,@claim_type,@incident_date,@reported_at,@garage_id,@description,
  @declarations,@documents_submitted,@estimate,@status,@status_updated_at,
  @reminders_sent,@last_reminder_at,@estimated_payable_inr,@customer_pays_inr,
  @gross_estimate_inr,@ncb_at_stake_inr,@last_decision,@approved_amount_inr,@created_at
)`);

function withVehicle(policy) {
  return { ...policy, make_model: policy.vehicle.make_model, reg_no: policy.vehicle.reg_no, first_registration_date: policy.vehicle.first_registration_date };
}

function loadStatic() {
  const tx = db.transaction(() => {
    for (const p of read('policies.json').policies) insPolicy.run({ ...withVehicle(p), zero_dep_addon: p.zero_dep_addon ? 1 : 0 });
    for (const g of read('garages.json').garages) insGarage.run({ ...g, network: g.network ? 1 : 0 });
  });
  tx();
}

function reset() {
  const seedClaims = read('seed_claims.json').claims;
  const tx = db.transaction(() => {
    db.exec('DELETE FROM claims; DELETE FROM notifications; DELETE FROM audit_log;');
    loadStatic();
    for (const c of seedClaims) {
      insClaim.run({
        claim_id: c.claim_id, policy_no: c.policy_no, claim_type: c.claim_type,
        incident_date: c.incident_date, reported_at: c.reported_at,
        garage_id: c.garage_id, description: c.description,
        declarations: JSON.stringify(c.declarations || {}),
        documents_submitted: JSON.stringify(c.documents_submitted || []),
        estimate: JSON.stringify(c.estimate || []),
        status: c.status, status_updated_at: c.status_updated_at,
        reminders_sent: c.reminders_sent ?? 0, last_reminder_at: c.last_reminder_at ?? null,
        estimated_payable_inr: c.approved_amount_inr ?? 0,
        customer_pays_inr: 0, gross_estimate_inr: 0, ncb_at_stake_inr: 0,
        last_decision: JSON.stringify({ seeded: true, status: c.status }),
        approved_amount_inr: c.approved_amount_inr ?? null,
        created_at: c.reported_at,
      });
    }
  });
  tx();
}

module.exports = { reset, read };
