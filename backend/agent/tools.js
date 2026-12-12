// Agent tools — thin, READ-ONLY wrappers over the pure engine and services.
// The agent cannot write to the database through tools. Every call is returned
// with a name + result so it can be shown in the UI and the audit trail.
const store = require('../services/store');
const { evaluate } = require('../engine/evaluate');

const TOOLS = {
  get_claim: {
    desc: 'Get the claim being reviewed: type, dates, documents, estimate lines, status.',
    run: (args) => {
      const c = store.getClaim(args.claim_id);
      if (!c) return { error: 'claim not found' };
      return { claim_id: c.claim_id, policy_no: c.policy_no, claim_type: c.claim_type, incident_date: c.incident_date, reported_at: c.reported_at, garage_id: c.garage_id, status: c.status, documents_submitted: c.documents_submitted, estimate: c.estimate, declarations: c.declarations, description: c.description };
    },
  },
  get_policy: {
    desc: 'Get the policy for a claim: IDV, dates, zero-dep add-on, NCB, deductibles context.',
    run: (args) => {
      const c = store.getClaim(args.claim_id);
      const p = c && store.getPolicy(c.policy_no);
      if (!p) return { error: 'policy not found' };
      return { policy_no: p.policy_no, idv_inr: p.idv_inr, start_date: p.start_date, end_date: p.end_date, zero_dep_addon: !!p.zero_dep_addon, ncb_percent: p.ncb_percent, base_od_premium_inr: p.base_od_premium_inr, vehicle: p.vehicle };
    },
  },
  get_claim_history: {
    desc: 'All claims on the same policy (for duplicate detection and zero-dep counting).',
    run: (args) => {
      const c = store.getClaim(args.claim_id);
      if (!c) return { error: 'claim not found' };
      return store.listClaims({ policy_no: c.policy_no }).map((x) => ({ claim_id: x.claim_id, incident_date: x.incident_date, status: x.status, claim_type: x.claim_type }));
    },
  },
  calculate_payout: {
    desc: 'Run the deterministic payout engine on the current claim data. Returns payable, customer share, per-line breakdown with depreciation.',
    run: (args) => {
      const c = store.getClaim(args.claim_id);
      const policy = c && store.getPolicy(c.policy_no);
      const garage = c && store.getGarage(c.garage_id);
      const history = c ? store.historyForPolicy(c.policy_no) : [];
      if (!c || !policy) return { error: 'claim/policy not found' };
      const d = evaluate(c, policy, garage, history);
      return { estimated_payable_inr: d.estimatedPayableInr, customer_pays_inr: d.customerPaysInr, breakdown: d.breakdown, ncb_at_stake_inr: d.ncbAtStakeInr, zero_dep_applied: d.zeroDepApplied };
    },
  },
  check_flags: {
    desc: 'Recompute the fraud/risk flags (B2) and the triage rule (B3) that put this claim in review, with reasons.',
    run: (args) => {
      const c = store.getClaim(args.claim_id);
      const policy = c && store.getPolicy(c.policy_no);
      const garage = c && store.getGarage(c.garage_id);
      const history = c ? store.historyForPolicy(c.policy_no) : [];
      if (!c || !policy) return { error: 'claim/policy not found' };
      const d = evaluate(c, policy, garage, history);
      return { flags: d.flags, rule: d.rule, reasons: d.reasons, explanation: d.explanation, missing_documents: d.missingDocuments, garage_network: garage ? garage.network : null };
    },
  },
  get_garage: {
    desc: 'Get the garage for a claim and whether it is in the cashless network.',
    run: (args) => {
      const c = store.getClaim(args.claim_id);
      const g = c && store.getGarage(c.garage_id);
      return g || { error: 'garage not found' };
    },
  },
};

// execute + audit each call; returns enriched log
function runTool(actorClaimId, name, args, at) {
  const tool = TOOLS[name];
  if (!tool) return { ok: false, result: { error: `unknown tool: ${name}` } };
  const result = tool.run({ claim_id: actorClaimId, ...args });
  store.addAudit.run(actorClaimId, 'agent', `TOOL_CALL:${name}`, null, null, null, JSON.stringify({ args, result }), at);
  return { ok: true, result };
}

module.exports = { TOOLS, runTool };
