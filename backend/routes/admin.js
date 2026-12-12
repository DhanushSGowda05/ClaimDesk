// Admin: reset + SLA run.
const express = require('express');
const store = require('../services/store');
const { reset } = require('../db/seed');
const { evaluate: slaEvaluate } = require('../sla/evaluate');
const { applySlaActions } = require('../services/slaActions');
const { nowIST } = require('./helpers');

const router = express.Router();

// POST /api/admin/reset — exact seed
router.post('/api/admin/reset', (_req, res) => {
  reset();
  res.json({});
});

// POST /api/admin/run-sla — run S1–S3 as of `now` (idempotent by construction)
router.post('/api/admin/run-sla', (req, res) => {
  const now = (req.body || {}).now || nowIST();
  const actions = slaEvaluate(store.openClaims(), now);
  applySlaActions(actions, now);
  res.json({ actions });
});

module.exports = router;
