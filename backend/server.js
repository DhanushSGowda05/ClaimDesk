// ClaimDesk backend — Express, port 8000. One process + SLA scheduler thread.
const express = require('express');
const path = require('path');
const routes = require('./routes');
const { reset } = require('./db/seed');
const { evaluate: slaEvaluate } = require('./sla/evaluate');
const store = require('./services/store');

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// CORS for the two frontends
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(routes);

// error normalization — always JSON, never HTML stack traces
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'INTERNAL', message: String(err.message || err) });
});

// seed only when empty — data must survive a restart (Level 1 checklist)
const claimCount = store.db.prepare('SELECT COUNT(*) n FROM claims').get().n;
if (claimCount === 0) reset();

// SLA scheduler: every 60s, run S1–S3 against real clock
setInterval(() => {
  try {
    const now = new Date().toISOString().replace(/\.\d+Z$/, '');
    const actions = slaEvaluate(store.openClaims(), now);
    for (const a of actions) {
      const c = store.getClaim(a.claim_id);
      if (!c) continue;
      if (a.action === 'REMINDER_SENT') {
        store.db.prepare('UPDATE claims SET reminders_sent = ?, last_reminder_at = ? WHERE claim_id = ?').run(c.reminders_sent + 1, now, c.claim_id);
        store.addNotification.run(c.claim_id, 'REMINDER', 'customer', JSON.stringify({ template: 'REMINDER' }), now);
      } else if (a.action === 'AUTO_CLOSED') {
        store.db.prepare('UPDATE claims SET status = ?, status_updated_at = ? WHERE claim_id = ?').run('AUTO_CLOSED', now, c.claim_id);
        store.addNotification.run(c.claim_id, 'AUTO_CLOSED', 'customer', JSON.stringify({ template: 'AUTO_CLOSED' }), now);
      } else if (a.action === 'SLA_BREACH') {
        const already = store.db.prepare("SELECT COUNT(*) n FROM notifications WHERE claim_id = ? AND template = 'SLA_BREACH' AND created_at >= ?").get(c.claim_id, c.status_updated_at).n;
        if (!already) store.addNotification.run(c.claim_id, 'SLA_BREACH', 'ops_lead', JSON.stringify({ template: 'SLA_BREACH' }), now);
      }
    }
  } catch (e) { console.error('SLA tick failed', e); }
}, 60_000).unref();

const PORT = process.env.PORT || 8000;
app.listen(PORT, () => console.log(`ClaimDesk backend on http://localhost:${PORT}`));
