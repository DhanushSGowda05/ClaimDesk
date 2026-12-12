// Shared route helpers.

// naive IST string, fine for demo logs
const nowIST = () => new Date().toISOString().replace(/\.\d+Z$/, '');

// Guarded ops transitions — human confirms rejections (B4 rule lives in the engine)
const ALLOWED = {
  REJECT_RECOMMENDED: ['REJECTED'],
  MANUAL_REVIEW: ['APPROVED', 'REJECTED', 'DOCS_PENDING'],
  SENIOR_REVIEW: ['APPROVED', 'REJECTED', 'DOCS_PENDING'],
  CUSTOMER_CONFIRMATION_PENDING: ['APPROVED', 'REJECTED', 'WITHDRAWN'],
  FAST_TRACK_APPROVED: ['SETTLED'],
  APPROVED: ['SETTLED'],
  DOCS_PENDING: ['APPROVED', 'REJECTED', 'AUTO_CLOSED'],
};

module.exports = { nowIST, ALLOWED };
