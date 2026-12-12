# ClaimDesk — car insurance claims, from first click to automation

Two apps, one backend, one truth: customers see what the ops desk sees —
status, required documents, and honest payout math, before and after filing.

## Run it (3 commands)

```bash
cd backend && npm install && node server.js        # backend + SQLite on :8000
node apps/server.js apps/customer 3000 &           # customer app on :3000
node apps/server.js apps/ops 3001 &                # ops desk on :3001
```

Data survives restarts (SQLite file at `data/claimdesk.db`).
`POST /api/admin/reset` (or restarting the backend) puts the database back to
`data/seed_claims.json` exactly.

**Try it:** customer app → identify with policy `MP-1006` + reg `KA-03-LM-4321` →
file a claim. Ops desk → any name → the queue. `python3 check_practice.py http://localhost:8000` → 7/7.

## Architecture

```
┌──────────────────┐      ┌──────────────────┐      ┌───────────────────────────────────┐
│ CUSTOMER APP     │      │ OPS DESK         │      │ BACKEND  :8000                    │
│ :3000 (vanilla   │      │ :3001 (vanilla   │      │ Node + Express + better-sqlite3   │
│  JS SPA, static) │      │  JS SPA, static) │      │                                   │
│                  │      │                  │ HTTP │  routes ──> services ──> SQLite    │
│ identify (policy │      │ shift sign-in →  │─────▶│            │                       │
│ + reg) → wizard  │      │ queue → detail → │      │            ▼                       │
│ w/ live payout   │      │ guarded actions  │      │  engine/ (PURE: R1–R8, B1–B3,     │
│ preview → track  │      │ + outbox view    │      │  Part A math)  sla/ (S1–S3 pure)   │
└──────────────────┘      └──────────────────┘      │            │                       │
        both talk only to the backend API           │   outbox + audit_log (append-only) │
                                                      └───────────────────────────────────┘
         ▲ check_practice.py (judges) talks to :8000 only
```

- **Engine is pure** — plain objects in, decision out; no DB/clock/LLM. That makes
  triage deterministic, unit-testable, and safe to re-run whenever documents change.
- **Outbox** (B4): notifications are recorded, never auto-sent on rejections —
  a human confirms first.
- **SLA job** (B5): a pure function over open claims + `now`; a scheduler thread runs
  it every 60s, `POST /api/admin/run-sla` runs it on demand.
- **Level 3 agent** (option 3B) is a *client* of this API: its tools are thin wrappers
  over `engine/` and `services/`; it writes only proposals; a human approves.

## API documentation

Base URL: `http://localhost:8000`

### Contract (used by the judges' script)

**POST /api/admin/reset**
- What: resets the DB to the seed data exactly (synchronous).
- Body: `{}` · Response: `{}`
- Example: `curl -X POST localhost:8000/api/admin/reset`

**POST /api/claims** — file + auto-triage a claim
- Body: a claim object (shape of `data/practice_claims.json`; `claim_id` echoed if provided)
- Response: `{"claim_id","status","flags":[],"estimated_payable_inr","missing_documents":[],"notifications":[],"customer_pays_inr"}`
- Example: `curl -X POST localhost:8000/api/claims -H 'Content-Type: application/json' -d '{"claim_id":"PC-1","policy_no":"MP-1006","claim_type":"accident","incident_date":"2026-12-01","reported_at":"2026-12-01T20:00:00","garage_id":"G-01","documents_submitted":["RC","DRIVING_LICENCE","REPAIR_ESTIMATE","PHOTOS"],"declarations":{"driver_had_valid_licence":true,"alcohol_involved":false,"commercial_use":false,"cause":"collision"},"estimate":[{"item":"Rear bumper","part_type":"plastic","amount_inr":7000}]}'`
  → `{"claim_id":"PC-1","status":"FAST_TRACK_APPROVED","flags":[],"estimated_payable_inr":2750,...,"notifications":["ACK","APPROVED"]}`

**POST /api/admin/run-sla** — SLA rules S1–S3 as of `now`
- Body: `{"now":"2026-12-12T18:00:00"}` · Response: `{"actions":[{"claim_id","action":"REMINDER_SENT"|"AUTO_CLOSED"|"SLA_BREACH"}]}` (sorted by claim_id)

### Product API (the two apps)

**GET /api/policies?policy_no=&reg_no=** — identify customer (404 + friendly message on miss/mismatch)
**GET /api/garages** — garage list with network flags
**GET /api/claims?policy_no=&status=&sort=** — queue / customer claim list (sorts: `oldest_update` default, `newest`, `payout`, `incident`)
**GET /api/claims/:id** — claim + policy + garage + fresh flags/missing docs + decision (rule + reasons + explanation) + estimate breakdown + notifications + audit history
**POST /api/claims/:id/documents** `{"documents":["FIR"]}` — add documents; the engine **re-runs the full R1–R8 cascade**; status changes reset SLA clocks
**POST /api/preview** — same body as /api/claims, nothing persisted; powers the wizard's live payout preview
**PATCH /api/claims/:id/status** `{"status","note","actor"}` — guarded ops transitions; rejections require a note; engine-only statuses can't be hand-set
**POST /api/claims/:id/customer-decision** `{"proceed":true|false}` — NCB advisory: customer proceeds (→ re-triaged, usually fast-track) or withdraws (keeps NCB)
**POST /api/claims/:id/notes** `{"note","actor"}` — audit note
**GET /api/notifications** — the outbox (ops view)

## Level 3 option chosen: 3B (Claims reviewer copilot)

For claims in `MANUAL_REVIEW` or `SENIOR_REVIEW`, the agent investigates via
tools (`get_policy`, `get_claim_history`, `calculate_payout`, `check_flags`,
`get_garage`) — all thin wrappers over the pure engine and services — then
recommends approve/reject with clause references and drafts the customer
message. **A human approves, edits or rejects every proposal**; the agent never
touches money decisions; every tool call is logged to the audit trail with the
proposals table.

## What's done, what isn't

- [x] Level 1 — customer app, ops desk, backend, SQLite; claim filed in one shows in the other; data survives restart; reset = seed; run in 3 commands
- [x] Level 2 — `python3 check_practice.py http://localhost:8000` → **7/7**; SLA fixture (reset + `now=2026-12-12T18:00:00`) → exactly `CL-0111 REMINDER_SENT, CL-0113 AUTO_CLOSED, CL-0115 SLA_BREACH`; engine is pure code, no hard-coded answers; every decision shows its rule + reasons
- [x] Level 3 — reviewer copilot (3B), human in control, tool calls audited

## Scope cuts (deliberate — see DECISION_LOG.md)

No auth (customer = policy+reg; ops = shift-name audit actor). No file uploads
(documents are types, per the contract). No renewal/purchase flow. No real
message sending (outbox only). Third-party liability out of scope (per brief).
