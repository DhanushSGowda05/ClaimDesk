// B2: flags computed on every triage run. Pure.
// Boundary reading (decision log #5): "less than 15 days" strict, "more than 7 days"
// strict, "within 3 days" inclusive, "more than 75%" strict, "more than ₹1,00,000" strict.
const { ts } = require('./depreciation');

const DAY = 24 * 60 * 60 * 1000;
const EXCLUDED_FROM_DUPLICATE = new Set(['REJECTED', 'AUTO_CLOSED']);

function earlyClaim(claim, policy) {
  return ts(claim.incident_date) - ts(policy.start_date) < 15 * DAY;
}

function lateIntimation(claim) {
  return ts(claim.reported_at) - ts(claim.incident_date) > 7 * DAY;
}

function duplicateSuspected(claim, history) {
  const thisIncident = ts(claim.incident_date);
  return (history || []).some((h) =>
    h.claim_id !== claim.claim_id &&
    h.policy_no === claim.policy_no &&
    !EXCLUDED_FROM_DUPLICATE.has(h.status) &&
    Math.abs(ts(h.incident_date) - thisIncident) <= 3 * DAY
  );
}

function totalLossCandidate(claim, gross, policy) {
  return claim.claim_type !== 'theft' && gross > 0.75 * Number(policy.idv_inr);
}

function highValue(payable) {
  return payable > 100000;
}

function zeroDepExhausted(policy, priorApprovedThisYear) {
  return !!policy.zero_dep_addon && priorApprovedThisYear >= 2;
}

function ncbAtStake(policy) {
  return Math.round((Number(policy.ncb_percent) * Number(policy.base_od_premium_inr)) / 100);
}

module.exports = {
  earlyClaim, lateIntimation, duplicateSuspected, totalLossCandidate,
  highValue, zeroDepExhausted, ncbAtStake, DAY, EXCLUDED_FROM_DUPLICATE,
};
