# API Contract — ClaimDesk

Base URL: `http://localhost:8000`. All bodies and responses are JSON. Errors are always `{error, message}` with an appropriate 4xx code — never HTML.

## Judges' contract (Level 2 scoring surface)

### POST /api/admin/reset
Resets the database to `data/seed_claims.json` exactly, synchronously.
- Body: `{}` → Response: `{}`

### POST /api/claims
File a claim; the engine triages it immediately.
- Body: a claim object (`data/practice_claims.json` shape). `claim_id` is echoed if provided, otherwise generated (`CL-####`).
- Response:
  ```json
  {
    "claim_id": "PC-1",
    "status": "FAST_TRACK_APPROVED",
    "flags": [],
    "estimated_payable_inr": 2750,
    "missing_documents": [],
    "notifications": ["ACK", "APPROVED"],
    "customer_pays_inr": 1000
  }
  ```
- Errors: 422 `POLICY_NOT_FOUND`, 422 `GARAGE_NOT_FOUND`.

### POST /api/admin/run-sla
Run SLA rules S1–S3 as of `now`.
- Body: `{"now": "2026-12-12T18:00:00"}` (`now` optional; defaults to server clock)
- Response: `{"actions": [{"claim_id": "CL-0111", "action": "REMINDER_SENT"}]}` — sorted by claim_id.
- Idempotent: reminders update their own clocks; breaches are reported every run but notified once per status window.

## Product API (the two apps)

| Method & path | Body / query | What it does |
|---|---|---|
| GET /api/policies?policy_no=&reg_no= | — | Identify a customer. 404 `POLICY_NOT_FOUND` / `REG_MISMATCH` with friendly copy |
| GET /api/garages | — | Garage list with network flags |
| GET /api/claims?policy_no=&status=&sort= | sort: `oldest_update` (default), `newest`, `payout`, `incident` | Queue / customer list |
| GET /api/claims/:id | — | Claim + policy + garage + fresh flags/missing docs + decision (rule, reasons, explanation) + estimate breakdown + notifications + audit history |
| POST /api/claims/:id/documents | `{"documents": ["FIR"]}` | Add documents → **full R1–R8 re-triage**; status changes reset SLA clocks |
| POST /api/preview | same as /api/claims | Run the engine on a draft without persisting (wizard live preview) |
| PATCH /api/claims/:id/status | `{"status", "note", "actor"}` | Guarded ops transitions (see table below); 422 on invalid moves |
| POST /api/claims/:id/customer-decision | `{"proceed": true\|false}` | R6 NCB advisory: proceed → re-triage (usually fast-track); false → WITHDRAWN, NCB kept |
| POST /api/claims/:id/notes | `{"note", "actor"}` | Audit-only note |
| GET /api/notifications | — | The outbox (200 most recent) |

### Allowed status transitions (PATCH)
```
REJECT_RECOMMENDED            → REJECTED (note required)
MANUAL_REVIEW / SENIOR_REVIEW → APPROVED | REJECTED (note) | DOCS_PENDING
CUSTOMER_CONFIRMATION_PENDING → APPROVED | REJECTED (note) | WITHDRAWN
FAST_TRACK_APPROVED / APPROVED → SETTLED
DOCS_PENDING                   → APPROVED | REJECTED (note) | AUTO_CLOSED
```
Rejections without a note are refused (422 `NOTE_REQUIRED`). Approvals default the amount to the engine's cached estimate.

## Level 3 API (agent, human-gated)

| Method & path | What it does |
|---|---|
| POST /api/claims/:id/agent-review | Copilot investigates via read-only tools (each call audit-logged), returns + stores a PENDING proposal: decision (APPROVE/REJECT/ESCALATE), reasons, clause refs, draft customer message, full tool-call log. Only for claims in MANUAL_REVIEW / SENIOR_REVIEW |
| GET /api/claims/:id/agent-proposals | Proposal history with tool calls |
| POST /api/agent/proposals/:id/decision | `{"action": "APPLY_APPROVE" \| "APPLY_REJECT" \| "DISMISS", "actor", "note"}` — the human gate. Applies or dismisses the proposal; only this endpoint moves claim state from a proposal |
