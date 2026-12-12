# ClaimDesk Backend — Low-Level Design

Express + better-sqlite3 (synchronous, WAL). One process, one scheduler interval. All money in INR integers (paise never used; single `Math.round` at the end of payout math). All timestamps are IST-naive strings, stored exactly as received.

---

## 1. Layered architecture

```
┌──────────────────────────────────────────────────────────┐
│ routes/            HTTP layer (thin controllers)         │
│   index.js        mounts: admin, catalog, claims, agent  │
│   helpers.js      nowIST(), ALLOWED transition table     │
├──────────────────────────────────────────────────────────┤
│ services/          orchestration + all DB access         │
│   store.js        SQLite queries, row↔claim mapping      │
│   slaActions.js   applies S1–S3 actions to DB            │
├──────────────────────────────────────────────────────────┤
│ engine/ + sla/     PURE domain core (no I/O, no clock)   │
│   evaluate.js     R1–R8 cascade                          │
│   payout.js       settlement math, rounding once at end  │
│   depreciation.js ts() date math (IST-naive)             │
│   documents.js    required-doc matrix                    │
│   flags.js        fraud/integrity flags                  │
│   sla/evaluate.js S1–S3, stateless, `now` is a param     │
├──────────────────────────────────────────────────────────┤
│ db/                infrastructure                        │
│   index.js        connection + DDL (WAL, FKs on)         │
│   seed.js         read/reset from data/seed_claims.json  │
│ agent/             LLM reviewer (separate, tool-using)   │
└──────────────────────────────────────────────────────────┘
```

**Dependency rule:** arrows point downward only. `engine/` and `sla/` require nothing above them. Violation symptom to watch for: any `require('../services/…')` inside `engine/`.

### Module responsibilities

| Module | Exports | Notes |
|---|---|---|
| `db/index.js` | `db` | Path from `CLAIMDESK_DB` env; `journal_mode=WAL`, `foreign_keys=ON` |
| `services/store.js` | all queries + `runEngine(claim)` | `runEngine` = fetch policy/garage/history → pure `evaluate(claim, policy, garage, history)` |
| `services/slaActions.js` | `applySlaActions(actions, now)` | Single implementation of S1/S2/S3 side effects + S3 dedupe |
| `routes/helpers.js` | `nowIST`, `ALLOWED` | `ALLOWED` is the authoritative state machine |
| `routes/index.js` | router | 4 mounted routers, nothing else |

---

## 2. Database schema & relations

SQLite, 6 tables. JSON columns are TEXT — parsed/mapped in `store.js` (`rowToClaim`), never inside the engine.

```
policies ──────────┐
  PK policy_no     │ (logical FK, not declared)
                   ▼
garages          claims ─────────┬──────────────┬───────────────────┐
  PK garage_id   PK claim_id     │              │                   │
                 FK~ policy_no   ▼              ▼                   ▼
                 FK~ garage_id notifications audit_log      agent_proposals
                                    (id)        (id)              (id)
                                    FK~ claim_id FK~ claim_id    FK~ claim_id
```

No `FOREIGN KEY` constraints are declared on `claims.policy_no`, `claims.garage_id`, or the child tables' `claim_id` — referential integrity is enforced at the route layer (422 `POLICY_NOT_FOUND` / `GARAGE_NOT_FOUND` on write; children are only ever written after a claim lookup succeeds). `PRAGMA foreign_keys = ON` is set for future use.

### 2.1 `policies` — master data, seeded, immutable at runtime

| Column | Type | Notes |
|---|---|---|
| policy_no | TEXT PK | `MP-####` |
| holder_name, city | TEXT | |
| make_model, reg_no, first_registration_date | TEXT | vehicle identity; depreciation age is computed from `first_registration_date` |
| idv_inr | INTEGER | insured declared value — payout ceiling base |
| start_date, end_date | TEXT | policy period; `active = ts(end_date) >= ts(today)` computed on read, never stored |
| zero_dep_addon | INTEGER (0/1) | **must bind as 0/1, never boolean** (better-sqlite3 throws) |
| ncb_percent | INTEGER | e.g. 20 |
| base_od_premium_inr | INTEGER | own-damage premium baseline |

### 2.2 `garages` — master data

| Column | Type | Notes |
|---|---|---|
| garage_id | TEXT PK | |
| name, city | TEXT | |
| network | INTEGER (0/1) | network ⇒ eligible for fast-track (with payout ≤ ₹25,000) |

### 2.3 `claims` — aggregate root

| Column | Type | Notes |
|---|---|---|
| claim_id | TEXT PK | `CL-####`, generated from `MAX(SUBSTR)+1`, floor 101 |
| policy_no | TEXT | ~policies |
| claim_type | TEXT | accident / theft / … (drives required-doc matrix) |
| incident_date, reported_at | TEXT | IST-naive; `reported_at` starts the SLA clock |
| garage_id | TEXT | ~garages |
| description | TEXT | free text |
| declarations | TEXT (JSON) | customer declarations map |
| documents_submitted | TEXT (JSON array) | deduped on merge in `POST /:id/documents` |
| estimate | TEXT (JSON array) | line items `{part, type, amount}` |
| status | TEXT | lifecycle column, see §4 |
| status_updated_at | TEXT | **SLA clock anchor** — reset on doc-add, restarted on every transition |
| reminders_sent | INTEGER | S1 counter |
| last_reminder_at | TEXT | S1 anchor |
| estimated_payable_inr, customer_pays_inr, gross_estimate_inr, ncb_at_stake_inr | INTEGER | cached engine output; **display recomputes fresh** — seeds carry no cached values |
| last_decision | TEXT (JSON) | `{rule, reasons, explanation, at}` |
| approved_amount_inr | INTEGER | set on APPROVED/SETTLED, else NULL |
| created_at | TEXT | |

### 2.4 `notifications` — the outbox (append-only)

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK AI | |
| claim_id | TEXT | ~claims |
| template | TEXT | `DOCS_MISSING / APPROVED / NCB_ADVISORY / REMINDER / AUTO_CLOSED / SLA_BREACH / REJECT_CONFIRMED / OPS_NOTE / WITHDRAWN` |
| audience | TEXT | `customer / ops / ops_lead` |
| payload | TEXT (JSON) | `{template, amount?, missing?, ncb?, note?}` |
| created_at | TEXT | S3 dedupe key: no prior `SLA_BREACH` row with `created_at >= status_updated_at` |

### 2.5 `audit_log` — append-only trail (the backbone)

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK AI | |
| claim_id | TEXT | ~claims |
| actor | TEXT | `engine / customer / sla / ops:<name> / agent` |
| action | TEXT | `TRIAGE / DOCUMENTS_ADDED / REMINDER_SENT / AUTO_CLOSED / SLA_BREACH / STATUS_CHANGE / NOTE / NCB_DECISION / PROPOSAL_MADE / PROPOSAL_APPLIED / PROPOSAL_DISMISSED` |
| from_status, to_status | TEXT | |
| rule | TEXT | engine/SLA rule id that drove it (R1–R8, S1–S3), else NULL |
| detail | TEXT (JSON) | reasons/explanation/added docs/proposal id |
| at | TEXT | |

### 2.6 `agent_proposals` — Level 3B

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK AI | |
| claim_id | TEXT | ~claims |
| tool_calls | TEXT (JSON) | audited read-only tool log |
| recommendation | TEXT | `APPROVE / REJECT` |
| reasons, clause_refs | TEXT (JSON) | |
| draft_message | TEXT | used as rejection note fallback |
| status | TEXT | `PENDING → ACCEPTED | DISMISSED` (single decision, 422 `ALREADY_DECIDED` after) |
| created_at | TEXT | |

---

## 3. Request flows (sequence)

### 3.1 Triage — `POST /api/claims`
```
validate policy_no → getPolicy        ─┐ 422 POLICY_NOT_FOUND
validate garage_id → getGarage        ─┘ 422 GARAGE_NOT_FOUND
build claim (defaults: description '', reported_at = nowIST())
d = runEngine(claim)                  ← pure evaluate, policy/garage/history fetched here
INSERT claims (cached payout cols, status=d.status, status_updated_at=reported_at)
FOR EACH d.notifications → INSERT notifications (audience: customer)
INSERT audit_log (actor 'engine', action TRIAGE, rule d.rule)
→ 200 {claim_id, status, flags, estimated_payable_inr, missing_documents, notifications, customer_pays_inr}
```

### 3.2 Document add — `POST /api/claims/:id/documents`
```
getClaim → 404
docs = dedupe(existing ∪ body.documents)
d = runEngine({...c, documents_submitted: docs})
UPDATE claims (docs + full decision refresh)   # ALWAYS rewrites, both branches
if d.status ≠ c.status:
    INSERT notification (status-mapped template)
INSERT audit (action DOCUMENTS_ADDED)
# status_updated_at = now ⇒ SLA clocks restart (decision log #1, deliberate)
```

### 3.3 SLA sweep — scheduler (60s) & `POST /api/admin/run-sla` share one path
```
actions = slaEvaluate(openClaims, now)          # pure, stateless
applySlaActions(actions, now):                  # services/slaActions.js
  REMINDER_SENT → reminders_sent+1, last_reminder_at, notify customer, audit S1
  AUTO_CLOSED   → status, status_updated_at, notify customer, audit S2
  SLA_BREACH    → if no SLA_BREACH notification WHERE created_at >= status_updated_at:
                    notify ops_lead + audit S3
                  # dedupe: rule re-fires every run, notification fires once per status window
```

### 3.4 Guarded transition — `PATCH /api/claims/:id/status`
```
getClaim → 404
ALLOWED[c.status].includes(status)              ─ 422 INVALID_TRANSITION
status==='REJECTED' && !note                    ─ 422 NOTE_REQUIRED (B4: human-authored reason)
approved_amount_inr = (APPROVED|SETTLED) ? body.amount ?? cached : NULL
UPDATE status
note → OPS_NOTE (audience ops); status → customer template (REJECT_CONFIRMED/APPROVED)
audit STATUS_CHANGE (actor ops:<name>)
```

### 3.5 Agent loop — proposal only, human applies
```
POST /:id/agent-review  → reviewClaim() (LLM + read-only tools) → INSERT agent_proposals (PENDING) + audit
POST /api/agent/proposals/:id/decision:
  DISMISS → status DISMISSED (any claim state)
  APPLY_APPROVE/APPLY_REJECT → claim must be MANUAL_REVIEW|SENIOR_REVIEW (422 CLAIM_NOT_IN_REVIEW)
                               REJECT requires note or draft_message (422 NOTE_REQUIRED)
                               status→ACCEPTED, claim transition, customer notification, audit
```

---

## 4. Claim status state machine

`ALLOWED` in `routes/helpers.js` is the spec; the engine sets the entry status.

```
                      (engine triage)
  DOCS_PENDING ─────┬──────────────► FAST_TRACK_APPROVED ──► SETTLED
   │  ▲             │ (docs complete, ≤₹25k, network garage)      ▲
   │  │ docs added  │                                             │
   │  └─────────────┼──► CUSTOMER_CONFIRMATION_PENDING ─┬─► APPROVED
   │                │      (NCB advisory)               ├─► REJECTED
   │                │                                   └─► WITHDRAWN
   ├─► MANUAL_REVIEW ─┬─► APPROVED ──► SETTLED
   │  (R7/R8 flags)   ├─► REJECTED
   │                  └─► DOCS_PENDING
   └─► SENIOR_REVIEW  (same exits as MANUAL_REVIEW)
  any open ──(S2)──► AUTO_CLOSED (terminal)
  REJECT_RECOMMENDED ──► REJECTED   (engine suggests; only ops confirms)
```

Every arrow is a guarded `PATCH` or an SLA/engine write, and every arrow writes one `audit_log` row.

---

## 5. Cross-cutting decisions

- **Purity boundary:** `engine/` + `sla/evaluate.js` never `require` db/services/agent and never call `new Date()`; `now`/`ts()` are injected. All date math goes through `ts()` in `engine/depreciation.js` (IST-naive string comparisons — no timezone drift).
- **Rounding:** exactly one `Math.round` at the end of payout math, never per line item.
- **Stale-cache policy:** stored payout columns are a write-through cache; `GET /api/claims` and `GET /api/claims/:id` recompute via `runEngine` for display. Seed claims ship without cached values on purpose.
- **Seed guard:** boot calls `reset()` only when `SELECT COUNT(*) FROM claims` is 0 — data must survive restarts.
- **Boolean binding:** any 0/1 column (zero_dep_addon, network) must be converted before `.run()`.
- **Error contract:** async/throwing handlers → centralized error middleware → always JSON `{error, message}`, never HTML stack traces; business rejections are 422 with a stable `error` code.
- **Env knobs (no code changes):** `PORT`, `CLAIMDESK_DB`, `BIFROST_KEY`, `CLAIMDESK_MODEL`.
- **Concurrency model:** better-sqlite3 is synchronous — no await in the DB path, no connection pool, transactions are implicit per statement. The only async boundary is the LLM agent call.
