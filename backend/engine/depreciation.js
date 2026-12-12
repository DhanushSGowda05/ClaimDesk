// Part A: depreciation rates. Pure — no imports, no I/O.
// Car age = FULL months from first_registration_date to incident_date;
// a month counts as complete only when the day of month has been reached.

const PART_RATE = {
  plastic: 0.50,
  rubber: 0.50,
  fibreglass: 0.30,
  glass: 0,
  paint: 0.25,
  labour: 0,
};

const METAL_BRACKETS = [
  [0, 6, 0.0], [7, 12, 0.05], [13, 24, 0.10], [25, 36, 0.15],
  [37, 48, 0.25], [49, 60, 0.35], [61, Infinity, 0.40],
];

// parse "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM:SS" as a naive UTC ms value
function ts(s) {
  if (s == null) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2}))?/.exec(String(s));
  if (!m) return null;
  const [, y, mo, d, h = 0, mi = 0, se = 0] = m;
  return Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
}

function fullMonthsBetween(fromDate, toDate) {
  const a = new Date(ts(fromDate)), b = new Date(ts(toDate));
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
  if (b.getUTCDate() < a.getUTCDate()) months -= 1; // day not yet reached → month incomplete
  return Math.max(0, months);
}

function metalRate(firstRegistrationDate, incidentDate) {
  const age = fullMonthsBetween(firstRegistrationDate, incidentDate);
  for (const [lo, hi, rate] of METAL_BRACKETS) {
    if (age >= lo && age <= hi) return rate;
  }
  return 0.40;
}

// zeroDep applies → 0% for every line
function rateFor(partType, policy, incidentDate, zeroDepApplies) {
  if (zeroDepApplies) return 0;
  if (partType === 'metal') return metalRate(policy.vehicle.first_registration_date, incidentDate);
  return PART_RATE[partType] ?? 0;
}

module.exports = { rateFor, metalRate, fullMonthsBetween, ts };
