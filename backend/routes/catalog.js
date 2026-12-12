// Catalog endpoints used by both apps: policies, garages, claim listing.
const express = require('express');
const store = require('../services/store');
const { ts } = require('../engine/depreciation');

const router = express.Router();

router.get('/api/policies', (req, res) => {
  const { policy_no, reg_no } = req.query;
  const p = store.getPolicy(policy_no);
  if (!p) return res.status(404).json({ error: 'POLICY_NOT_FOUND', message: 'We could not find that policy number. Check your policy card or call us.' });
  if (reg_no && p.reg_no !== reg_no) return res.status(404).json({ error: 'REG_MISMATCH', message: 'That registration does not match this policy. Check the number on your policy card or call us.' });
  res.json({ policy: { policy_no: p.policy_no, holder: p.holder_name, city: p.city, vehicle: p.vehicle, idv_inr: p.idv_inr, start_date: p.start_date, end_date: p.end_date, zero_dep_addon: !!p.zero_dep_addon, ncb_percent: p.ncb_percent, base_od_premium_inr: p.base_od_premium_inr, active: ts(p.end_date) >= ts(new Date().toISOString().slice(0, 10)) } });
});

router.get('/api/garages', (_req, res) => res.json({ garages: store.listGarages() }));

router.get('/api/claims', (req, res) => res.json({ claims: store.listClaims(req.query) }));

router.get('/api/notifications', (_req, res) => res.json({ notifications: store.listAllNotifications() }));

module.exports = router;
