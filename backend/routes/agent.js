// Level 3B: reviewer copilot — proposals and human decisions.
const express = require('express');
const store = require('../services/store');

const router = express.Router();

// POST /api/claims/:id/agent-review — agent investigates via tools, saves a PROPOSAL
router.post('/api/claims/:id/agent-review', async (req, res) => {
  const { reviewClaim } = require('../agent/agent');
  const now = new Date().toISOString().slice(0, 19);
  try {
    const { toolLog, recommendation } = await reviewClaim(req.params.id, now);
    const info = store.db.prepare('INSERT INTO agent_proposals (claim_id, tool_calls, recommendation, reasons, clause_refs, draft_message, status, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(req.params.id, JSON.stringify(toolLog), recommendation.decision, JSON.stringify(recommendation.reasons || []),
        JSON.stringify(recommendation.clause_refs || []), recommendation.draft_message || '', 'PENDING', now);
    store.addAudit.run(req.params.id, 'agent', 'PROPOSAL_MADE', null, null, null, JSON.stringify({ proposal_id: info.lastInsertRowid, decision: recommendation.decision }), now);
    res.json({ proposal_id: info.lastInsertRowid, decision: recommendation.decision, reasons: recommendation.reasons, clause_refs: recommendation.clause_refs, draft_message: recommendation.draft_message, tool_calls: toolLog });
  } catch (e) {
    res.status(422).json({ error: 'AGENT_FAILED', message: String(e.message || e) });
  }
});

// GET /api/claims/:id/agent-proposals — list proposals for a claim
router.get('/api/claims/:id/agent-proposals', (req, res) => {
  const rows = store.db.prepare('SELECT * FROM agent_proposals WHERE claim_id = ? ORDER BY id DESC').all(req.params.id);
  res.json({ proposals: rows.map((r) => ({ ...r, tool_calls: JSON.parse(r.tool_calls), reasons: JSON.parse(r.reasons), clause_refs: JSON.parse(r.clause_refs) })) });
});

// POST /api/agent/proposals/:id/decision — human accepts (with optional edit), or rejects
router.post('/api/agent/proposals/:id/decision', (req, res) => {
  const { action, actor, note } = req.body || {}; // action: APPLY_APPROVE | APPLY_REJECT | DISMISS
  const p = store.db.prepare('SELECT * FROM agent_proposals WHERE id = ?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'PROPOSAL_NOT_FOUND' });
  if (p.status !== 'PENDING') return res.status(422).json({ error: 'ALREADY_DECIDED' });
  const now = new Date().toISOString().slice(0, 19);
  const claim = store.getClaim(p.claim_id);
  if (action === 'DISMISS') {
    store.db.prepare('UPDATE agent_proposals SET status = ? WHERE id = ?').run('DISMISSED', p.id);
    store.addAudit.run(p.claim_id, `ops:${actor || 'unknown'}`, 'PROPOSAL_DISMISSED', claim.status, claim.status, null, JSON.stringify({ proposal_id: p.id }), now);
    return res.json({ ok: true, status: 'DISMISSED' });
  }
  if (action !== 'APPLY_APPROVE' && action !== 'APPLY_REJECT') return res.status(422).json({ error: 'BAD_ACTION' });
  if (!['MANUAL_REVIEW', 'SENIOR_REVIEW'].includes(claim.status)) return res.status(422).json({ error: 'CLAIM_NOT_IN_REVIEW' });
  const status = action === 'APPLY_APPROVE' ? 'APPROVED' : 'REJECTED';
  if (status === 'REJECTED' && !note && !p.draft_message) return res.status(422).json({ error: 'NOTE_REQUIRED' });
  store.db.prepare('UPDATE agent_proposals SET status = ? WHERE id = ?').run('ACCEPTED', p.id);
  store.updateClaimStatus.run(status, now, action === 'APPLY_APPROVE' ? claim.estimated_payable_inr : null, claim.claim_id);
  store.addNotification.run(claim.claim_id, status === 'APPROVED' ? 'APPROVED' : 'REJECT_CONFIRMED', 'customer',
    JSON.stringify({ template: status === 'APPROVED' ? 'APPROVED' : 'REJECT_CONFIRMED', note: note || p.draft_message }), now);
  store.addAudit.run(claim.claim_id, `ops:${actor || 'unknown'}`, 'PROPOSAL_APPLIED', claim.status, status, null,
    JSON.stringify({ proposal_id: p.id, agent_recommended: p.recommendation }), now);
  res.json({ ok: true, claim_id: claim.claim_id, status });
});

module.exports = router;
