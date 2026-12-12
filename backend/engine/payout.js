// Part A: payout estimate. Pure.
// payout = Σ line×(1−dep) − 1000 deductible, clamped [0, IDV], rounded once at the end.
// Theft: payout = IDV − 1000 (estimate lines ignored).
const { rateFor } = require('./depreciation');

const DEDUCTIBLE = 1000;

function grossEstimate(estimate) {
  return (estimate || []).reduce((s, l) => s + (Number(l.amount_inr) || 0), 0);
}

function lineBreakdown(claim, policy, zeroDepApplies) {
  return (claim.estimate || []).map((l) => {
    const rate = rateFor(l.part_type, policy, claim.incident_date, zeroDepApplies);
    const amount = Number(l.amount_inr) || 0;
    return { item: l.item, part_type: l.part_type, amount_inr: amount, dep_rate: rate, payable_line: Math.round(amount * (1 - rate)) };
  });
}

function payout(claim, policy, zeroDepApplies) {
  const idv = Number(policy.idv_inr);
  if (claim.claim_type === 'theft') {
    const payable = Math.max(0, Math.round(idv - DEDUCTIBLE));
    const gross = grossEstimate(claim.estimate);
    return { payable, customerPays: Math.max(0, gross - payable), gross, breakdown: [] };
  }
  const breakdown = lineBreakdown(claim, policy, zeroDepApplies);
  let sum = breakdown.reduce((s, l) => s + l.payable_line, 0);
  let payable = sum - DEDUCTIBLE;
  if (payable < 0) payable = 0;
  if (payable > idv) payable = idv;
  payable = Math.round(payable);
  const gross = grossEstimate(claim.estimate);
  return { payable, customerPays: Math.max(0, gross - payable), gross, breakdown };
}

module.exports = { payout, grossEstimate, DEDUCTIBLE };
