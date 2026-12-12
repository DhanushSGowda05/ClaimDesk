// ClaimDesk backend — Express, port 8000. One process + SLA scheduler thread.
const express = require('express');
const path = require('path');
const routes = require('./routes');
const { reset } = require('./db/seed');
const { evaluate: slaEvaluate } = require('./sla/evaluate');
const store = require('./services/store');
const { applySlaActions } = require('./services/slaActions');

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
    applySlaActions(actions, now);
  } catch (e) { console.error('SLA tick failed', e); }
}, 60_000).unref();

const PORT = process.env.PORT || 8000;
app.listen(PORT, () => console.log(`ClaimDesk backend on http://localhost:${PORT}`));
