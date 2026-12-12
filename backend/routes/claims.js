// Claim lifecycle: triage, detail, documents, preview, guarded status transitions,
// notes, customer NCB decision.
const express = require('express');
const store = require('../services/store');
const { nowIST, ALLOWED } = require('./helpers');

const router = express.Router();

// POST /api/claims — file a claim, triage immediately, echo claim_id
router.post('/api/claims', (req, res) => {
  const body = req.body || {};
  const policy = store.getPolicy(body.policy_no);
  if (!policy) return res.status(422).json({ error: 'POLICY_NOT_FOUND', message: `policy ${body.policy_no} not found` });
  if (!store.getGarage(body.garage_id)) return res.status(422).json({ error: 'GARAGE_NOT_FOUND', message: `garage ${body.garage_id} not found` });

  const claim = {
    claim_id: body.claim_id || store.nextClaimId(),
    policy_no: body.policy_no,
    claim_type: body.claim_type,
    incident_date: body.incident_date,
    reported_at: body.reported_at || nowIST(),
    garage_id: body.garage_id,
    description: body.description || '',
    declarations: body.declarations || {},
    documents_submitted: body.documents_submitted || [],
    estimate: body.estimate || [],
  };

  const d = store.runEngine(claim);

  store.insertClaim.run({
    ...claim,
    declarations: JSON.stringify(claim.declarations),
    documents_submitted: JSON.stringify(claim.documents_submitted),
    estimate: JSON.stringify(claim.estimate),
    status: d.status, status_updated_at: claim.reported_at,
    estimated_payable_inr: d.estimatedPayableInr, customer_pays_inr: d.customerPaysInr,
    gross_estimate_inr: d.grossEstimateInr, ncb_at_stake_inr: d.ncbAtStakeInr,
    last_decision: JSON.stringify({ rule: d.rule, reasons: d.reasons, explanation: d.explanation, at: nowIST() }),
    created_at: nowIST(),
  });

  for (const template of d.notifications) {
    store.addNotification.run(claim.claim_id, template, 'customer', JSON.stringify({ template, amount: d.estimatedPayableInr, missing: d.missingDocuments, ncb: d.ncbAtStakeInr }), nowIST());
  }
  store.addAudit.run(claim.claim_id, 'engine', 'TRIAGE', null, d.status, d.rule, JSON.stringify({ reasons: d.reasons, explanation: d.explanation }), nowIST());

  res.json({
    claim_id: claim.claim_id,
    status: d.status,
    flags: d.flags,
    estimated_payable_inr: d.estimatedPayableInr,
    missing_documents: d.missingDocuments,
    notifications: d.notifications,
    customer_pays_inr: d.customerPaysInr,
  });
});

router.get('/api/claims/:id', (req, res) => {
  const c = store.getClaim(req.params.id);
  if (!c) return res.status(404).json({ error: 'CLAIM_NOT_FOUND' });
  const policy = store.getPolicy(c.policy_no);
  const garage = store.getGarage(c.garage_id);
  const d = store.runEngine(c); // recompute flags/missing fresh — they can't go stale
  res.json({
    claim: { ...c, estimated_payable_inr: c.estimated_payable_inr || d.estimatedPayableInr, customer_pays_inr: c.customer_pays_inr || d.customerPaysInr },
    policy, garage,
    flags: d.flags, missing_documents: d.missingDocuments,
    decision: { rule: d.rule, reasons: d.reasons, explanation: d.explanation, ncb_at_stake_inr: d.ncbAtStakeInr, stored: c.last_decision },
    breakdown: d.breakdown, notifications: store.listNotifications(c.claim_id),
    history: store.listAudit(c.claim_id),
  });
});

// POST /api/claims/:id/documents — add documents, re-run cascade (decision log #1)
router.post('/api/claims/:id/documents', (req, res) => {
  const c = store.getClaim(req.params.id);
  if (!c) return res.status(404).json({ error: 'CLAIM_NOT_FOUND' });
  const added = Array.isArray(req.body.documents) ? req.body.documents : [];
  const docs = [...new Set([...c.documents_submitted, ...added])];
  const updated = { ...c, documents_submitted: docs };
  const d = store.runEngine(updated);
  const at = nowIST();
  if (d.status !== c.status) {
    store.updateClaimDocs.run(JSON.stringify(docs), d.status, at, d.estimatedPayableInr, d.customerPaysInr, d.grossEstimateInr, d.ncbAtStakeInr, JSON.stringify({ rule: d.rule, reasons: d.reasons, explanation: d.explanation, at }), c.claim_id);
    const event = d.status === 'DOCS_PENDING' ? 'DOCS_MISSING' : d.status === 'FAST_TRACK_APPROVED' ? 'APPROVED' : d.status === 'CUSTOMER_CONFIRMATION_PENDING' ? 'NCB_ADVISORY' : null;
    if (event) store.addNotification.run(c.claim_id, event, 'customer', JSON.stringify({ template: event, amount: d.estimatedPayableInr, missing: d.missingDocuments, ncb: d.ncbAtStakeInr }), at);
    store.addAudit.run(c.claim_id, 'customer', 'DOCUMENTS_ADDED', c.status, d.status, d.rule, JSON.stringify({ added, explanation: d.explanation }), at);
  } else {
    store.updateClaimDocs.run(JSON.stringify(docs), d.status, at, d.estimatedPayableInr, d.customerPaysInr, d.grossEstimateInr, d.ncbAtStakeInr, JSON.stringify({ rule: d.rule, reasons: d.reasons, explanation: d.explanation, at }), c.claim_id);
    store.addAudit.run(c.claim_id, 'customer', 'DOCUMENTS_ADDED', c.status, d.status, d.rule, JSON.stringify({ added }), at);
  }
  res.json({ claim_id: c.claim_id, status: d.status, flags: d.flags, missing_documents: d.missingDocuments, notifications: store.listNotifications(c.claim_id).map((n) => n.template) });
});

// POST /api/preview — run the engine on a draft claim without persisting (wizard live preview)
router.post('/api/preview', (req, res) => {
  const body = req.body || {};
  const policy = store.getPolicy(body.policy_no);
  if (!policy) return res.status(404).json({ error: 'POLICY_NOT_FOUND' });
  const d = store.runEngine({ ...body, reported_at: body.reported_at || nowIST() });
  res.json({ status: d.status, flags: d.flags, estimated_payable_inr: d.estimatedPayableInr, customer_pays_inr: d.customerPaysInr, gross_estimate_inr: d.grossEstimateInr, breakdown: d.breakdown, ncb_at_stake_inr: d.ncbAtStakeInr, missing_documents: d.missingDocuments, rule: d.rule, explanation: d.explanation });
});

// PATCH /api/claims/:id/status — guarded ops transitions (human confirms rejections)
router.patch('/api/claims/:id/status', (req, res) => {
  const c = store.getClaim(req.params.id);
  if (!c) return res.status(404).json({ error: 'CLAIM_NOT_FOUND' });
  const { status, note, actor } = req.body || {};
  const actorName = actor ? `ops:${actor}` : 'ops:unknown';
  if (!ALLOWED[c.status] || !ALLOWED[c.status].includes(status)) {
    return res.status(422).json({ error: 'INVALID_TRANSITION', message: `cannot move ${c.status} → ${status}` });
  }
  if (status === 'REJECTED' && !note) {
    return res.status(422).json({ error: 'NOTE_REQUIRED', message: 'a rejection needs a reason for the audit trail and the customer message' });
  }
  const at = nowIST();
  const approvedAmount = (status === 'APPROVED' || status === 'SETTLED') ? (req.body.amount ?? c.estimated_payable_inr) : null;
  store.updateClaimStatus.run(status, at, approvedAmount, c.claim_id);
  if (note) {
    store.addNotification.run(c.claim_id, 'OPS_NOTE', 'ops', JSON.stringify({ note }), at);
  }
  const customerMsg = { REJECTED: 'REJECT_CONFIRMED', APPROVED: 'APPROVED', SETTLED: 'APPROVED' }[status];
  if (customerMsg) store.addNotification.run(c.claim_id, customerMsg, 'customer', JSON.stringify({ template: customerMsg, amount: approvedAmount, note }), at);
  store.addAudit.run(c.claim_id, actorName, 'STATUS_CHANGE', c.status, status, null, JSON.stringify({ note: note || null }), at);
  res.json({ claim_id: c.claim_id, status });
});

router.post('/api/claims/:id/notes', (req, res) => {
  const c = store.getClaim(req.params.id);
  if (!c) return res.status(404).json({ error: 'CLAIM_NOT_FOUND' });
  const at = nowIST();
  store.addAudit.run(c.claim_id, `ops:${req.body.actor || 'unknown'}`, 'NOTE', c.status, c.status, null, JSON.stringify({ note: req.body.note }), at);
  res.json({ ok: true });
});

// NCB advisory decision: customer proceeds or withdraws
router.post('/api/claims/:id/customer-decision', (req, res) => {
  const c = store.getClaim(req.params.id);
  if (!c) return res.status(404).json({ error: 'CLAIM_NOT_FOUND' });
  if (c.status !== 'CUSTOMER_CONFIRMATION_PENDING') return res.status(422).json({ error: 'NO_DECISION_PENDING' });
  const proceed = !!(req.body || {}).proceed;
  const at = nowIST();
  const garage = store.getGarage(c.garage_id);
  let next = 'WITHDRAWN';
  if (proceed) {
    const d = store.runEngine({ ...c, documents_submitted: c.documents_submitted });
    next = (d.estimatedPayableInr <= 25000 && garage.network) ? 'FAST_TRACK_APPROVED' : 'MANUAL_REVIEW';
  }
  store.updateClaimStatus.run(next, at, next === 'FAST_TRACK_APPROVED' ? c.estimated_payable_inr : null, c.claim_id);
  const event = next === 'FAST_TRACK_APPROVED' ? 'APPROVED' : next === 'WITHDRAWN' ? 'WITHDRAWN' : null;
  if (event) store.addNotification.run(c.claim_id, event, 'customer', JSON.stringify({ template: event, amount: c.estimated_payable_inr }), at);
  store.addAudit.run(c.claim_id, 'customer', 'NCB_DECISION', c.status, next, 'R6', JSON.stringify({ proceed }), at);
  res.json({ claim_id: c.claim_id, status: next });
});

module.exports = router;
