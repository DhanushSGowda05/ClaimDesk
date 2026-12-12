// B1: documents required by claim type. Pure.
const REQUIRED = {
  accident: ['RC', 'DRIVING_LICENCE', 'REPAIR_ESTIMATE', 'PHOTOS'],
  theft: ['RC', 'DRIVING_LICENCE', 'FIR', 'BOTH_KEYS'],
  flood: ['RC', 'PHOTOS', 'REPAIR_ESTIMATE'],
  glass: ['RC', 'PHOTOS', 'REPAIR_ESTIMATE'],
};

function requiredFor(claimType) {
  return REQUIRED[claimType] || [];
}

function missingDocuments(claim) {
  const required = requiredFor(claim.claim_type);
  const submitted = new Set(claim.documents_submitted || []);
  return required.filter((d) => !submitted.has(d));
}

module.exports = { requiredFor, missingDocuments };
