const STATUS = {
  DOCS_PENDING: { label: 'DOCS_PENDING', cls: 'docs', icon: '📄' },
  MANUAL_REVIEW: { label: 'MANUAL_REVIEW', cls: 'review', icon: '🔍' },
  SENIOR_REVIEW: { label: 'SENIOR_REVIEW', cls: 'review', icon: '🔍' },
  CUSTOMER_CONFIRMATION_PENDING: { label: 'CUSTOMER_CONFIRMATION_PENDING', cls: 'docs', icon: '🤔' },
  FAST_TRACK_APPROVED: { label: 'FAST_TRACK_APPROVED', cls: 'approved', icon: '⚡' },
  APPROVED: { label: 'APPROVED', cls: 'approved', icon: '✅' },
  SETTLED: { label: 'SETTLED', cls: 'approved', icon: '🏁' },
  REJECT_RECOMMENDED: { label: 'REJECT_RECOMMENDED', cls: 'hold', icon: '⏸️' },
  REJECTED: { label: 'REJECTED', cls: 'rejected', icon: '❌' },
  AUTO_CLOSED: { label: 'AUTO_CLOSED', cls: 'closed', icon: '🌙' },
  WITHDRAWN: { label: 'WITHDRAWN', cls: 'closed', icon: '👋' },
};
const FLAG_LABEL = {
  EARLY_CLAIM: 'EARLY', LATE_INTIMATION: 'LATE', DUPLICATE_SUSPECTED: 'DUP',
  TOTAL_LOSS_CANDIDATE: 'TOTAL-LOSS', HIGH_VALUE: 'HIGH-₹', ZERO_DEP_EXHAUSTED: 'ZDEP-EX',
  NCB_ADVISORY: 'NCB', POLICY_INACTIVE: 'POL-INACT', EXCLUSION: 'EXCL',
};
const DOC_NAMES = { RC: 'RC', DRIVING_LICENCE: 'Licence', REPAIR_ESTIMATE: 'Estimate', PHOTOS: 'Photos', FIR: 'FIR', BOTH_KEYS: 'Keys' };
const fmt = (n) => '₹' + Number(n).toLocaleString('en-IN');
