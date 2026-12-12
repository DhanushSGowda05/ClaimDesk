# Database Schema — ClaimDesk

One SQLite file: `data/claimdesk.db` (WAL mode, foreign keys on). Managed by `better-sqlite3`; schema in `backend/db/index.js`; seeding/reset in `backend/db/seed.js`.

## policies (static reference, from data/policies.json)
| Column | Type | Notes |
|---|---|---|
| policy_no | TEXT PK | e.g. `MP-1006` |
| holder_name, city | TEXT | |
| make_model, reg_no, first_registration_date | TEXT | flattened from the kit's `vehicle` object |
| idv_inr | INTEGER | insured declared value |
| start_date, end_date | TEXT | policy period, inclusive |
| zero_dep_addon | INTEGER 0/1 | |
| ncb_percent | INTEGER | no-claim bonus % |
| base_od_premium_inr | INTEGER | NCB amount = round(ncb_percent × base / 100) |

## garages (static reference, from data/garages.json)
| Column | Type |
|---|---|
| garage_id | TEXT PK |
| name, city | TEXT |
| network | INTEGER 0/1 — only `G-02` is non-network |

## claims (the heart)
| Column | Type | Notes |
|---|---|---|
| claim_id | TEXT PK | judges' echo, or `CL-####` sequence for app filings |
| policy_no, claim_type, incident_date, reported_at, garage_id | TEXT | |
| description | TEXT | customer's words |
| declarations | TEXT (JSON) | licence/alcohol/commercial/cause |
| documents_submitted | TEXT (JSON array) | |
| estimate | TEXT (JSON array) | line items `{item, part_type, amount_inr}` |
| status | TEXT | engine statuses + terminal states |
| status_updated_at | TEXT | SLA clock anchor — reset on every transition |
| reminders_sent | INTEGER | S1 counter |
| last_reminder_at | TEXT | S1 window anchor |
| estimated_payable_inr, customer_pays_inr, gross_estimate_inr, ncb_at_stake_inr | INTEGER | cached engine outputs |
| last_decision | TEXT (JSON) | rule + reasons + explanation + at |
| approved_amount_inr | INTEGER | set only by human approve/settle |
| created_at | TEXT | |

## notifications (outbox — append only, nothing is auto-sent)
| Column | Type |
|---|---|
| id | INTEGER PK AUTO |
| claim_id | TEXT |
| template | TEXT (ACK, DOCS_MISSING, APPROVED, NCB_ADVISORY, REMINDER, AUTO_CLOSED, SLA_BREACH, REJECT_CONFIRMED, WITHDRAWN, OPS_NOTE) |
| audience | TEXT (customer / ops / ops_lead) |
| payload | TEXT (JSON) |
| created_at | TEXT |

## audit_log (append only — every actor's every action)
| Column | Type |
|---|---|
| id | INTEGER PK AUTO |
| claim_id, actor | TEXT (`engine`, `sla`, `agent`, `customer`, `ops:<name>`) |
| action | TEXT (TRIAGE, DOCUMENTS_ADDED, REMINDER_SENT, AUTO_CLOSED, SLA_BREACH, STATUS_CHANGE, NCB_DECISION, NOTE, TOOL_CALL:<name>, PROPOSAL_MADE, PROPOSAL_APPLIED, PROPOSAL_DISMISSED) |
| from_status, to_status, rule | TEXT (nullable) |
| detail | TEXT (JSON) |
| at | TEXT |

## agent_proposals (Level 3)
| Column | Type |
|---|---|
| id | INTEGER PK AUTO |
| claim_id | TEXT |
| tool_calls | TEXT (JSON) — every tool invocation with args + results |
| recommendation | TEXT (APPROVE / REJECT / ESCALATE) |
| reasons, clause_refs | TEXT (JSON arrays) |
| draft_message | TEXT — customer-facing draft |
| status | TEXT (PENDING / ACCEPTED / DISMISSED) — a human always sets this |
| created_at | TEXT |

## Reset semantics
`POST /api/admin/reset` deletes claims/notifications/audit_log/agent_proposals and re-inserts `data/seed_claims.json` exactly; policies/garages are re-upserted. Server startup seeds **only if the claims table is empty** — data survives restarts (Level 1 requirement).
