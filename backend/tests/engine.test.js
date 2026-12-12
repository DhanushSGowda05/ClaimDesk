// Engine + SLA tests against ground truth (practice_expected.json, seed fixtures).
// Run: node --test backend/tests/
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');

const { evaluate } = require('../engine/evaluate');
const { evaluate: slaEvaluate } = require('../sla/evaluate');

const DATA = path.join(__dirname, '..', '..', 'data');
const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const policies = Object.fromEntries(read('policies.json').policies.map((p) => [p.policy_no, p]));
const garages = Object.fromEntries(read('garages.json').garages.map((g) => [g.garage_id, g]));
const seedClaims = read('seed_claims.json').claims;
const practice = read('practice_claims.json').claims;
const expected = Object.fromEntries(read('practice_expected.json').expected.map((e) => [e.claim_id, e]));

// fresh-reset semantics: each practice claim is evaluated against seed data only
function runEngine(claim) {
  const p = policies[claim.policy_no];
  const g = garages[claim.garage_id];
  const history = seedClaims.filter((c) => c.policy_no === claim.policy_no);
  return evaluate(claim, p, g, history);
}

for (const claim of practice) {
  test(`practice ${claim.claim_id}`, () => {
    const d = runEngine(claim);
    const e = expected[claim.claim_id];
    assert.equal(d.status, e.status, `status: got ${d.status}`);
    assert.deepEqual([...d.flags].sort(), [...e.flags].sort(), 'flags');
    assert.ok(Math.abs(d.estimatedPayableInr - e.estimated_payable_inr) <= 1, `payable: got ${d.estimatedPayableInr}, want ${e.estimated_payable_inr}`);
    assert.deepEqual([...d.missingDocuments].sort(), [...e.missing_documents].sort(), 'missing docs');
    assert.deepEqual(d.notifications, e.notifications, 'notifications (order-sensitive)');
  });
}

// seed verifications: every approved amount must match the engine's math
const seedChecks = [
  ['CL-0101', 18000], ['CL-0102', 26500], ['CL-0103', 5875],
  ['CL-0104', 10000], ['CL-0106', 26500], ['CL-0110', 9800],
];
for (const [id, amount] of seedChecks) {
  test(`seed ${id} approved_amount = ${amount}`, () => {
    const c = seedClaims.find((x) => x.claim_id === id);
    const d = runEngine(c);
    assert.ok(Math.abs(d.estimatedPayableInr - amount) <= 1, `got ${d.estimatedPayableInr}`);
  });
}

test('SLA fixture: now=2026-12-12T18:00:00 on fresh seed → exactly CL-0111, CL-0113, CL-0115', () => {
  const open = seedClaims.filter((c) => ['DOCS_PENDING', 'MANUAL_REVIEW', 'SENIOR_REVIEW'].includes(c.status));
  const actions = slaEvaluate(open, '2026-12-12T18:00:00');
  assert.deepEqual(actions, [
    { claim_id: 'CL-0111', action: 'REMINDER_SENT' },
    { claim_id: 'CL-0113', action: 'AUTO_CLOSED' },
    { claim_id: 'CL-0115', action: 'SLA_BREACH' },
  ]);
});

// MP-1008 trap: 2 settled claims in-year → zero-dep exhausted + full depreciation
test('hidden-trap MP-1008: zero-dep exhausted, depreciation applies', () => {
  const claim = {
    claim_id: 'NEW-1', policy_no: 'MP-1008', claim_type: 'accident',
    incident_date: '2026-12-10', reported_at: '2026-12-10T10:00:00', garage_id: 'G-08',
    declarations: { driver_had_valid_licence: true, alcohol_involved: false, commercial_use: false, cause: 'collision' },
    documents_submitted: ['RC', 'DRIVING_LICENCE', 'REPAIR_ESTIMATE', 'PHOTOS'],
    estimate: [{ item: 'Bumper', part_type: 'plastic', amount_inr: 10000 }, { item: 'Labour', part_type: 'labour', amount_inr: 2000 }],
  };
  const d = runEngine(claim);
  // car age 2024-12-20 → 2026-12-10 = 23 full months → metal 10% (n/a), plastic 50%
  // zero-dep exhausted → normal dep: 5000 + 2000 − 1000 = 6000
  assert.ok(d.flags.includes('ZERO_DEP_EXHAUSTED'));
  assert.equal(d.estimatedPayableInr, 6000);
});

// boundary probes
test('boundary: R7 at exactly ₹25,000 with network garage fast-tracks', () => {
  const claim = {
    claim_id: 'B-1', policy_no: 'MP-1006', claim_type: 'glass',
    incident_date: '2026-12-10', reported_at: '2026-12-10T10:00:00', garage_id: 'G-01',
    declarations: { driver_had_valid_licence: true, cause: 'collision' },
    documents_submitted: ['RC', 'PHOTOS', 'REPAIR_ESTIMATE'],
    estimate: [{ item: 'Windshield', part_type: 'glass', amount_inr: 26000 }],
  };
  assert.equal(runEngine(claim).status, 'FAST_TRACK_APPROVED'); // 26000−1000=25000 ≤ 25000
});

test('boundary: EARLY_CLAIM day 15 does not trip (strict <)', () => {
  const claim = {
    claim_id: 'B-2', policy_no: 'MP-1007', claim_type: 'glass',
    incident_date: '2026-12-15', reported_at: '2026-12-15T10:00:00', garage_id: 'G-07',
    declarations: { driver_had_valid_licence: true, cause: 'collision' },
    documents_submitted: ['RC', 'PHOTOS', 'REPAIR_ESTIMATE'],
    estimate: [{ item: 'Glass', part_type: 'glass', amount_inr: 3000 }],
  };
  const d = runEngine(claim);
  assert.ok(!d.flags.includes('EARLY_CLAIM'), 'start 2026-11-30 +15d = 12-15 → not early');
  assert.equal(d.status, 'FAST_TRACK_APPROVED');
});

test('boundary: non-network garage small claim → MANUAL_REVIEW (R8)', () => {
  const claim = {
    claim_id: 'B-3', policy_no: 'MP-1012', claim_type: 'glass',
    incident_date: '2026-12-10', reported_at: '2026-12-10T10:00:00', garage_id: 'G-02',
    declarations: { driver_had_valid_licence: true, cause: 'collision' },
    documents_submitted: ['RC', 'PHOTOS', 'REPAIR_ESTIMATE'],
    estimate: [{ item: 'Glass', part_type: 'glass', amount_inr: 3000 }],
  };
  assert.equal(runEngine(claim).status, 'MANUAL_REVIEW');
});
