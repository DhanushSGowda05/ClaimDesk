// Every status means the same thing in both apps. Customers get plain words.
// `short` is the compact label for chips and timeline jumps.
const STATUS = {
  DOCS_PENDING: { chip: 'docs', icon: '📄', short: 'Documents needed', human: "We're waiting for documents from you", next: 'Add the missing documents and we\u2019ll move your claim forward the same day.' },
  MANUAL_REVIEW: { chip: 'review', icon: '🔍', short: 'Officer review', human: 'A claims officer is reviewing your claim', next: 'We\u2019ll update you within 48 hours — no need to call.' },
  SENIOR_REVIEW: { chip: 'review', icon: '🔍', short: 'Senior review', human: 'Your claim is with our senior team', next: 'Large or theft claims get a senior check. We\u2019ll be in touch within 48 hours.' },
  CUSTOMER_CONFIRMATION_PENDING: { chip: 'choice', icon: '🤔', short: 'Your choice', human: 'Your call: claiming may cost more than it pays', next: 'This claim pays less than the no-claim bonus you\u2019d lose. Your choice — no rush.' },
  FAST_TRACK_APPROVED: { chip: 'approved', icon: '⚡', short: 'Fast-tracked', human: 'Fast-tracked — approved!', next: 'Your garage handles repairs; we pay them directly (cashless).' },
  APPROVED: { chip: 'approved', icon: '✅', short: 'Approved', human: 'Approved', next: 'Payout is on its way.' },
  SETTLED: { chip: 'approved', icon: '🏁', short: 'Settled', human: 'Settled', next: 'This claim is complete. Thank you!' },
  REJECT_RECOMMENDED: { chip: 'hold', icon: '⏸️', short: 'Senior check', human: 'With our senior team', next: 'We\u2019re doing final checks. Nothing is decided yet.' },
  REJECTED: { chip: 'rejected', icon: '❌', short: 'Rejected', human: 'Not covered this time', next: 'See the reason in your history, or talk to us — we\u2019ll explain.' },
  AUTO_CLOSED: { chip: 'closed', icon: '🌙', short: 'Closed', human: 'Closed — we didn\u2019t receive your documents', next: 'Talk to us to reopen this claim.' },
  WITHDRAWN: { chip: 'closed', icon: '👋', short: 'Withdrawn', human: 'Withdrawn by you', next: 'You decided not to claim. Your no-claim bonus is safe.' },
};
const FLAG_HUMAN = {
  EARLY_CLAIM: 'Filed very early in the policy period',
  LATE_INTIMATION: 'Reported more than 7 days after the incident',
  DUPLICATE_SUSPECTED: 'Looks similar to another claim on this policy',
  TOTAL_LOSS_CANDIDATE: 'Repair may cost more than the car is worth',
  HIGH_VALUE: 'High-value claim',
  ZERO_DEP_EXHAUSTED: 'Zero-dep benefit already used this policy year',
  NCB_ADVISORY: 'Claiming may cost more than it pays',
  POLICY_INACTIVE: 'Policy not active on the incident date',
  EXCLUSION: 'Not covered under policy terms',
};
const DOC_NAMES = {
  RC: { name: 'Registration certificate (RC)', hint: 'The car\u2019s RC book or card.' },
  DRIVING_LICENCE: { name: 'Driving licence', hint: 'The driver\u2019s licence at the time of the incident.' },
  REPAIR_ESTIMATE: { name: 'Repair estimate', hint: 'The garage\u2019s cost estimate.' },
  PHOTOS: { name: 'Photos of the damage', hint: 'A few clear photos help us decide faster.' },
  FIR: { name: 'Police report (FIR)', hint: 'From the police station. Add it later if you don\u2019t have it yet.' },
  BOTH_KEYS: { name: 'Both car keys', hint: 'Required for theft claims.' },
};
const fmt = (n) => '₹' + Number(n).toLocaleString('en-IN');
