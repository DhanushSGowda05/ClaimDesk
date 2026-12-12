// Every status means the same thing in both apps. The ops desk speaks in
// stage codes on a cause list; customers get plain words.
const STATUS = {
  DOCS_PENDING: { label: 'DOCS_PENDING', code: 'DR', cls: 'docs', stage: 'Documents pending', sla: 'docs', },
  MANUAL_REVIEW: { label: 'MANUAL_REVIEW', code: 'MR', cls: 'review', stage: 'Manual review', sla: 'review' },
  SENIOR_REVIEW: { label: 'SENIOR_REVIEW', code: 'SR', cls: 'review', stage: 'Senior review', sla: 'review' },
  CUSTOMER_CONFIRMATION_PENDING: { label: 'CUSTOMER_CONFIRMATION_PENDING', code: 'CP', cls: 'review', stage: "Customer's choice", sla: 'choice' },
  FAST_TRACK_APPROVED: { label: 'FAST_TRACK_APPROVED', code: 'FT', cls: 'pass', stage: 'Fast-track approved', sla: null },
  APPROVED: { label: 'APPROVED', code: 'AP', cls: 'pass', stage: 'Approved', sla: null },
  SETTLED: { label: 'SETTLED', code: 'ST', cls: 'pass', stage: 'Settled', sla: null },
  REJECT_RECOMMENDED: { label: 'REJECT_RECOMMENDED', code: 'RR', cls: 'review', stage: 'Reject recommended', sla: null },
  REJECTED: { label: 'REJECTED', code: 'RJ', cls: 'reject', stage: 'Rejected', sla: null },
  AUTO_CLOSED: { label: 'AUTO_CLOSED', code: 'AC', cls: 'closed', stage: 'Auto-closed', sla: null },
  WITHDRAWN: { label: 'WITHDRAWN', code: 'WD', cls: 'closed', stage: 'Withdrawn', sla: null },
};
const FLAG_LABEL = {
  EARLY_CLAIM: 'EARLY', LATE_INTIMATION: 'LATE', DUPLICATE_SUSPECTED: 'DUP',
  TOTAL_LOSS_CANDIDATE: 'TOTAL-LOSS', HIGH_VALUE: 'HIGH-₹', ZERO_DEP_EXHAUSTED: 'ZDEP-EX',
  NCB_ADVISORY: 'NCB', POLICY_INACTIVE: 'POL-INACT', EXCLUSION: 'EXCL',
};
const DOC_NAMES = { RC: 'RC', DRIVING_LICENCE: 'Licence', REPAIR_ESTIMATE: 'Estimate', PHOTOS: 'Photos', FIR: 'FIR', BOTH_KEYS: 'Keys' };
const fmt = (n) => '₹' + Number(n).toLocaleString('en-IN');
