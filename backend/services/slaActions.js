// Apply SLA actions (S1–S3) to the DB. Shared by the 60s scheduler in server.js
// and POST /api/admin/run-sla so the dedupe rule lives in exactly one place.
const store = require('./store');

function applySlaActions(actions, now) {
  for (const a of actions) {
    const c = store.getClaim(a.claim_id);
    if (!c) continue;
    if (a.action === 'REMINDER_SENT') {
      store.db.prepare('UPDATE claims SET reminders_sent = ?, last_reminder_at = ? WHERE claim_id = ?').run(c.reminders_sent + 1, now, c.claim_id);
      store.addNotification.run(c.claim_id, 'REMINDER', 'customer', JSON.stringify({ template: 'REMINDER' }), now);
      store.addAudit.run(c.claim_id, 'sla', 'REMINDER_SENT', c.status, c.status, 'S1', JSON.stringify({ reminders_sent: c.reminders_sent + 1, now }), now);
    } else if (a.action === 'AUTO_CLOSED') {
      store.db.prepare('UPDATE claims SET status = ?, status_updated_at = ? WHERE claim_id = ?').run('AUTO_CLOSED', now, c.claim_id);
      store.addNotification.run(c.claim_id, 'AUTO_CLOSED', 'customer', JSON.stringify({ template: 'AUTO_CLOSED' }), now);
      store.addAudit.run(c.claim_id, 'sla', 'AUTO_CLOSED', c.status, 'AUTO_CLOSED', 'S2', JSON.stringify({ now }), now);
    } else if (a.action === 'SLA_BREACH') {
      // dedupe: S3 is stateless and keeps matching while the claim sits in review —
      // report the action every run, but notify/audit only once per status window
      const already = store.db.prepare("SELECT COUNT(*) n FROM notifications WHERE claim_id = ? AND template = 'SLA_BREACH' AND created_at >= ?").get(c.claim_id, c.status_updated_at).n;
      if (!already) {
        store.addNotification.run(c.claim_id, 'SLA_BREACH', 'ops_lead', JSON.stringify({ template: 'SLA_BREACH' }), now);
        store.addAudit.run(c.claim_id, 'sla', 'SLA_BREACH', c.status, c.status, 'S3', JSON.stringify({ now }), now);
      }
    }
  }
}

module.exports = { applySlaActions };
