// B5: SLA rules S1–S3. Pure: (open claim rows, now) → actions.
// Boundary reading: S1 "at least 72 hours" inclusive; S2 "at least 15 days" inclusive;
// S3 "more than 48 hours" strict.
const { ts } = require('../engine/depreciation');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function evaluate(claims, now) {
  const t = ts(now);
  const actions = [];
  for (const c of claims) {
    if (c.status === 'DOCS_PENDING') {
      const reference = c.last_reminder_at || c.status_updated_at;
      if (c.reminders_sent < 3 && t - ts(reference) >= 72 * HOUR) {
        actions.push({ claim_id: c.claim_id, action: 'REMINDER_SENT' });
      } else if (c.reminders_sent >= 3 && t - ts(c.status_updated_at) >= 15 * DAY) {
        actions.push({ claim_id: c.claim_id, action: 'AUTO_CLOSED' });
      }
    } else if (c.status === 'MANUAL_REVIEW' || c.status === 'SENIOR_REVIEW') {
      if (t - ts(c.status_updated_at) > 48 * HOUR) {
        actions.push({ claim_id: c.claim_id, action: 'SLA_BREACH' });
      }
    }
  }
  actions.sort((a, b) => (a.claim_id < b.claim_id ? -1 : 1));
  return actions;
}

module.exports = { evaluate };
