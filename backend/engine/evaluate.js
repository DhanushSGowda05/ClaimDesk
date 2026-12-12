// The engine: B2 flags + B3 triage cascade (R1–R8, first match wins) over Part A math.
// PURE: plain objects in, decision out. No db, no clock, no network.
const { payout } = require('./payout');
const { missingDocuments } = require('./documents');
const f = require('./flags');
const { ts } = require('./depreciation');

const APPROVED_STATUSES = new Set(['FAST_TRACK_APPROVED', 'APPROVED', 'SETTLED']);

function exclusionHit(claim) {
  const d = claim.declarations || {};
  if (d.driver_had_valid_licence === false) return 'driver without valid licence';
  if (d.alcohol_involved === true) return 'alcohol or drugs involved';
  if (d.commercial_use === true) return 'private car used commercially';
  const cause = String(d.cause || '').toLowerCase();
  if (cause.includes('mechanical') || cause.includes('electrical') || cause.includes('wear'))
    return `cause: ${d.cause} (mechanical/electrical breakdown or wear and tear)`;
  return null;
}

function policyActive(claim, policy) {
  const i = ts(claim.incident_date);
  return i >= ts(policy.start_date) && i <= ts(policy.end_date); // inclusive (M-7)
}

function priorApprovedThisYear(claim, policy, history) {
  const start = ts(policy.start_date), end = ts(policy.end_date);
  return (history || []).filter((h) =>
    h.claim_id !== claim.claim_id &&
    h.policy_no === policy.policy_no &&
    APPROVED_STATUSES.has(h.status) &&
    ts(h.incident_date) >= start && ts(h.incident_date) <= end
  ).length;
}

function evaluate(claim, policy, garage, history) {
  // ---- Part A: money ----
  const priorApproved = priorApprovedThisYear(claim, policy, history);
  const zeroDepApplies = !!policy.zero_dep_addon && priorApproved < 2;
  const money = payout(claim, policy, zeroDepApplies);
  const ncb = f.ncbAtStake(policy);
  const missing = missingDocuments(claim);

  // ---- B2: flags ----
  const flags = [];
  if (f.earlyClaim(claim, policy)) flags.push('EARLY_CLAIM');
  if (f.lateIntimation(claim)) flags.push('LATE_INTIMATION');
  if (f.duplicateSuspected(claim, history)) flags.push('DUPLICATE_SUSPECTED');
  if (f.totalLossCandidate(claim, money.gross, policy)) flags.push('TOTAL_LOSS_CANDIDATE');
  if (f.highValue(money.payable)) flags.push('HIGH_VALUE');
  if (f.zeroDepExhausted(policy, priorApproved)) flags.push('ZERO_DEP_EXHAUSTED');

  // ---- B3: cascade, first match wins ----
  let payable = money.payable;
  let status, rule, reasons, explanation, event = null;

  if (!policyActive(claim, policy)) {
    status = 'REJECT_RECOMMENDED'; flags.push('POLICY_INACTIVE'); payable = 0;
    rule = 'R1'; reasons = [`incident_date ${claim.incident_date} outside policy period ${policy.start_date}..${policy.end_date}`];
    explanation = 'R1: policy not active on incident date → reject recommended (human confirms).';
  } else if (exclusionHit(claim)) {
    status = 'REJECT_RECOMMENDED'; flags.push('EXCLUSION'); payable = 0;
    rule = 'R2'; reasons = [exclusionHit(claim)];
    explanation = `R2: exclusion — ${exclusionHit(claim)} → reject recommended (human confirms).`;
  } else if (missing.length > 0) {
    status = 'DOCS_PENDING'; event = 'DOCS_MISSING';
    rule = 'R3'; reasons = [`missing: ${missing.join(', ')}`];
    explanation = `R3: missing documents (${missing.join(', ')}) → docs pending.`;
  } else if (claim.claim_type === 'theft' || flags.includes('TOTAL_LOSS_CANDIDATE') || flags.includes('HIGH_VALUE')) {
    status = 'SENIOR_REVIEW';
    rule = 'R4';
    reasons = [];
    if (claim.claim_type === 'theft') reasons.push('theft');
    if (flags.includes('TOTAL_LOSS_CANDIDATE')) reasons.push('total loss candidate');
    if (flags.includes('HIGH_VALUE')) reasons.push('high value');
    explanation = `R4: ${reasons.join(' + ')} → senior review.`;
  } else if (flags.includes('EARLY_CLAIM') || flags.includes('LATE_INTIMATION') || flags.includes('DUPLICATE_SUSPECTED')) {
    status = 'MANUAL_REVIEW';
    rule = 'R5';
    reasons = flags.filter((x) => ['EARLY_CLAIM', 'LATE_INTIMATION', 'DUPLICATE_SUSPECTED'].includes(x));
    explanation = `R5: ${reasons.join(' + ')} → manual review.`;
  } else if (ncb > 0 && payable < ncb) {
    status = 'CUSTOMER_CONFIRMATION_PENDING'; event = 'NCB_ADVISORY'; flags.push('NCB_ADVISORY');
    rule = 'R6'; reasons = [`payout ₹${payable.toLocaleString('en-IN')} < NCB at stake ₹${ncb.toLocaleString('en-IN')}`];
    explanation = `R6: claim pays ₹${payable.toLocaleString('en-IN')} but would reset NCB worth ₹${ncb.toLocaleString('en-IN')} → customer decides.`;
  } else if (payable <= 25000 && garage && garage.network) {
    status = 'FAST_TRACK_APPROVED'; event = 'APPROVED';
    rule = 'R7'; reasons = [`payout ₹${payable.toLocaleString('en-IN')} ≤ ₹25,000`, 'network garage'];
    explanation = `R7: payout ₹${payable.toLocaleString('en-IN')} ≤ ₹25,000, network garage → fast track.`;
  } else {
    status = 'MANUAL_REVIEW';
    rule = 'R8';
    reasons = payable > 25000 ? [`payout ₹${payable.toLocaleString('en-IN')} > ₹25,000`] : ['garage not in network'];
    explanation = `R8: ${reasons[0]} → manual review.`;
  }

  const notifications = ['ACK'];
  if (event) notifications.push(event); // REJECT_RECOMMENDED sends nothing beyond ACK (B4)

  return {
    status, flags, rule, reasons, explanation,
    estimatedPayableInr: payable,
    customerPaysInr: money.customerPays,
    grossEstimateInr: money.gross,
    breakdown: money.breakdown,
    ncbAtStakeInr: ncb,
    zeroDepApplied: zeroDepApplies,
    missingDocuments: missing,
    notifications,
  };
}

module.exports = { evaluate, policyActive, exclusionHit, priorApprovedThisYear, APPROVED_STATUSES };
