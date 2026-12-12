// Every status means the same thing in both apps. The ops desk now shares the
// customer app's chip vocabulary (icon/short/chip) plus desk-only fields
// (stage, sla) so both apps read as one product.
const STATUS = {
  DOCS_PENDING: { label: 'DOCS_PENDING', chip: 'docs', icon: '📄', short: 'Documents needed', stage: 'Documents pending', sla: 'docs', },
  MANUAL_REVIEW: { label: 'MANUAL_REVIEW', chip: 'review', icon: '🔍', short: 'Officer review', stage: 'Manual review', sla: 'review' },
  SENIOR_REVIEW: { label: 'SENIOR_REVIEW', chip: 'review', icon: '🔍', short: 'Senior review', stage: 'Senior review', sla: 'review' },
  CUSTOMER_CONFIRMATION_PENDING: { label: 'CUSTOMER_CONFIRMATION_PENDING', chip: 'choice', icon: '🤔', short: "Customer's choice", stage: "Customer's choice", sla: 'choice' },
  FAST_TRACK_APPROVED: { label: 'FAST_TRACK_APPROVED', chip: 'approved', icon: '⚡', short: 'Fast-tracked', stage: 'Fast-track approved', sla: null },
  APPROVED: { label: 'APPROVED', chip: 'approved', icon: '✅', short: 'Approved', stage: 'Approved', sla: null },
  SETTLED: { label: 'SETTLED', chip: 'approved', icon: '🏁', short: 'Settled', stage: 'Settled', sla: null },
  REJECT_RECOMMENDED: { label: 'REJECT_RECOMMENDED', chip: 'hold', icon: '⏸️', short: 'Senior check', stage: 'Reject recommended', sla: null },
  REJECTED: { label: 'REJECTED', chip: 'rejected', icon: '❌', short: 'Rejected', stage: 'Rejected', sla: null },
  AUTO_CLOSED: { label: 'AUTO_CLOSED', chip: 'closed', icon: '🌙', short: 'Closed', stage: 'Auto-closed', sla: null },
  WITHDRAWN: { label: 'WITHDRAWN', chip: 'closed', icon: '👋', short: 'Withdrawn', stage: 'Withdrawn', sla: null },
};
const FLAG_LABEL = {
  EARLY_CLAIM: 'EARLY', LATE_INTIMATION: 'LATE', DUPLICATE_SUSPECTED: 'DUP',
  TOTAL_LOSS_CANDIDATE: 'TOTAL-LOSS', HIGH_VALUE: 'HIGH-₹', ZERO_DEP_EXHAUSTED: 'ZDEP-EX',
  NCB_ADVISORY: 'NCB', POLICY_INACTIVE: 'POL-INACT', EXCLUSION: 'EXCL',
};
const DOC_NAMES = { RC: 'RC', DRIVING_LICENCE: 'Licence', REPAIR_ESTIMATE: 'Estimate', PHOTOS: 'Photos', FIR: 'FIR', BOTH_KEYS: 'Keys' };
const fmt = (n) => '₹' + Number(n).toLocaleString('en-IN');
