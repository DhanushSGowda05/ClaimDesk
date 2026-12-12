# Requirements — ClaimDesk

Functional and non-functional requirements, mapped to how each is satisfied. This is the viva checklist.

## Functional

### Customer app (:3000)
| # | Requirement | Where |
|---|---|---|
| C1 | Identify by policy number + vehicle registration | Identify screen → `GET /api/policies` |
| C2 | File a claim (type, date, description, garage, documents, estimate) | 5-step wizard → `POST /api/claims` |
| C3 | See honest payout math *before* filing | Live preview → `POST /api/preview` |
| C4 | See payout vs. no-claim-bonus trade-off and choose | NCB advisory screen → `POST /api/claims/:id/customer-decision` |
| C5 | Track claim: status, next step, what's needed, history | Track screen → `GET /api/claims/:id` |
| C6 | Add missing documents; claim re-triages immediately | Track screen → `POST /api/claims/:id/documents` |

### Ops app (:3001)
| # | Requirement | Where |
|---|---|---|
| O1 | Sign in with shift name (audit actor) | Sign-in screen |
| O2 | Queue with filters/sorts; open claims first; SLA-risk markers | Queue → `GET /api/claims` |
| O3 | Claim detail: policy, incident, documents, estimate, engine decision + rule + reasons | Detail → `GET /api/claims/:id` |
| O4 | Guarded status transitions; rejections require a note | `PATCH /api/claims/:id/status` |
| O5 | AI copilot proposals with visible tool calls; human accepts/dismisses | `POST /api/claims/:id/agent-review`, `POST /api/agent/proposals/:id/decision` |
| O6 | Notification outbox view (nothing is auto-sent on rejection) | Outbox → `GET /api/notifications` |

### Backend (:8000)
| # | Requirement | Where |
|---|---|---|
| B1 | Judges' API contract: reset, file+triage, run-sla | `routes/index.js` |
| B2 | Pure rules engine (no LLM, no DB, no clock) | `engine/` |
| B3 | SLA automation + scheduler | `sla/evaluate.js` + 60s `setInterval` |
| B4 | Full audit trail of every actor's action | `audit_log` table |

## Non-functional
- **Determinism**: engine output is a pure function of (claim, policy, garage, history); `now` is injected.
- **Persistence**: SQLite file `data/claimdesk.db`; data survives restarts; `POST /api/admin/reset` restores seed exactly.
- **Zero build tooling**: both frontends are vanilla-JS static SPAs — `npm install` only for the backend.
- **Security posture**: no secrets in code (LLM key from env/config at runtime), input validation on all writes, JSON-only error responses.
- **Run in 3 commands** (see README).
