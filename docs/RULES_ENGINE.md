# Rules Engine — ClaimDesk

The complete, implemented rule set. The engine lives in `backend/engine/` and is **pure**: plain objects in, decision out — no database, no clock, no LLM. Boundary readings are locked in `DECISION_LOG.md`.

## Part A — payout math

- **Theft**: `payable = IDV − 1,000` (compulsory deductible). Customer pays the rest of any bill.
- **Accident / flood / glass**: per estimate line, apply depreciation by part type, then subtract ₹1,000 once:
  ```
  gross      = Σ line.amount_inr
  depreciated= Σ round(line.amount_inr × (1 − dep_rate(line.part_type, vehicle_age)))
  payable    = clamp(depreciated − 1000, 0, IDV)
  customer_pays = gross − payable
  ```
- **Depreciation rates by age** (full months from first registration to incident; a day counts as a month once the day-of-month is reached):

  | Part | < 6 months | 6–11 | 12–23 | 24–35 | 36–59 | 60+ |
  |---|---|---|---|---|---|---|
  | Metal | 0% | 5% | 10% | 20% | 30% | 40% |
  | Plastic / rubber | 0% | 15% | 30% | 40% | 45% | 50% |
  | Paint | 0% | 10% | 20% | 25% | 30% | 35% |
  | Glass | 0% (all ages) | | | | | |
  | Labour | 0% (all ages) | | | | | |

- **Zero-dep add-on**: skips part depreciation for the *first two* approved claims in the policy year (statuses FAST_TRACK_APPROVED / APPROVED / SETTLED, incident date within the policy period, inclusive). Prior approved count ≥ 2 → normal depreciation applies and `ZERO_DEP_EXHAUSTED` flags.
- Rounding: once, at the end, half-up (`Math.round`).

## B1 — required documents by claim type
- accident: RC, DRIVING_LICENCE, REPAIR_ESTIMATE, PHOTOS
- theft: RC, DRIVING_LICENCE, FIR, BOTH_KEYS
- flood: RC, PHOTOS, REPAIR_ESTIMATE
- glass: RC, PHOTOS, REPAIR_ESTIMATE

## B2 — flags (computed on every triage run)
| Flag | Condition | Boundary reading |
|---|---|---|
| EARLY_CLAIM | incident < 15 days after policy start | strict `<` |
| LATE_INTIMATION | reported > 7 days after incident | strict `>` |
| DUPLICATE_SUSPECTED | another claim, same policy, incident within 3 days | inclusive window; REJECTED/AUTO_CLOSED excluded |
| TOTAL_LOSS_CANDIDATE | gross > 75% of IDV, not theft | strict `>` |
| HIGH_VALUE | payable > ₹1,00,000 | strict `>` |
| ZERO_DEP_EXHAUSTED | zero-dep add-on and ≥ 2 prior approved claims this year | see Part A |
| NCB_ADVISORY | added by R6 | — |
| POLICY_INACTIVE / EXCLUSION | added by R1 / R2 | — |

`ncb_at_stake = round(ncb_percent × base_od_premium_inr / 100)`.

## B3 — triage cascade (first match wins)
| Rule | Condition | Status | Notification |
|---|---|---|---|
| R1 | policy not active on incident date (inclusive bounds) | REJECT_RECOMMENDED | ACK only |
| R2 | exclusion: no valid licence / alcohol / commercial use / mechanical-electrical breakdown / wear-and-tear | REJECT_RECOMMENDED | ACK only |
| R3 | required documents missing | DOCS_PENDING | ACK, DOCS_MISSING |
| R4 | theft, or TOTAL_LOSS_CANDIDATE, or HIGH_VALUE | SENIOR_REVIEW | ACK |
| R5 | EARLY_CLAIM / LATE_INTIMATION / DUPLICATE_SUSPECTED | MANUAL_REVIEW | ACK |
| R6 | NCB at stake > 0 **and** payout < NCB at stake | CUSTOMER_CONFIRMATION_PENDING | ACK, NCB_ADVISORY |
| R7 | payout ≤ ₹25,000 and network garage | FAST_TRACK_APPROVED | ACK, APPROVED |
| R8 | otherwise | MANUAL_REVIEW | ACK |

`estimated_payable_inr` is always computed; R1/R2 force it to 0. The customer also gets `customer_pays_inr` (gross − payable).

**Re-triage**: adding documents re-runs the whole cascade and resets `status_updated_at` (SLA clocks restart).

## B4 — notification outbox
Notifications are recorded (never sent): templates ACK, DOCS_MISSING, APPROVED, NCB_ADVISORY, REMINDER, AUTO_CLOSED, SLA_BREACH, REJECT_CONFIRMED, WITHDRAWN, OPS_NOTE. **Rejections are never emitted without a human confirming** — R1/R2 produce a recommendation only.

## B5 — SLA automation (evaluated with an injected `now`)
| Rule | Condition | Action |
|---|---|---|
| S1 | DOCS_PENDING, reminders < 3, ≥ 72h since last reminder (or status change) | REMINDER_SENT (increments counter, sets last_reminder_at) |
| S2 | DOCS_PENDING, reminders ≥ 3, ≥ 15 days since status change | AUTO_CLOSED |
| S3 | MANUAL_REVIEW or SENIOR_REVIEW, > 48h since status change | SLA_BREACH (reported every run; notified once per status window) |

Actions are returned sorted by claim_id. A 60s scheduler runs S1–S3 against the real clock; `POST /api/admin/run-sla` runs it on demand with an optional `now`.
