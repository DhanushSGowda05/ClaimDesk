# Architecture — ClaimDesk

Modular monolith: one backend process owns the database and the rules; two static frontends talk to it over HTTP. No message queues, no microservices — the whole product fits in one repo and three processes.

```
┌────────────────────┐   ┌────────────────────┐
│ CUSTOMER APP :3000 │   │ OPS DESK :3001     │
│ vanilla-JS SPA     │   │ vanilla-JS SPA     │
│ identify → wizard  │   │ shift sign-in →    │
│ → track → decide   │   │ queue → detail →   │
│                    │   │ guarded actions   │
└─────────┬──────────┘   └─────────┬──────────┘
          └──────────┬─────────────┘
                     ▼  HTTP (JSON, CORS)
        ┌────────────────────────────────┐
        │ BACKEND :8000 (Express)        │
        │  routes/      HTTP handlers    │
        │  services/   all DB access    │
        │  engine/     PURE rules      │  ◄─ no DB, no clock, no LLM
        │  sla/        PURE S1–S3      │  ◄─ (now injected)
        │  agent/      LLM copilot     │  ◄─ read-only tools only
        │  scheduler   60s SLA tick    │
        └──────────────┬─────────────────┘
                       ▼
              SQLite (WAL) — data/claimdesk.db
              policies · garages · claims · notifications
              audit_log · agent_proposals
```

## The one principle: purity at the core
`engine/` and `sla/evaluate` are pure functions: (facts) → (decision). Everything impure — HTTP, DB, clocks, the LLM — lives at the edges. Consequences:

1. **Deterministic triage** — the same claim always gets the same answer (check_practice 7/7 depends on it).
2. **Safe re-runs** — adding documents re-triages by re-calling the same pure function; nothing can go stale.
3. **Testable without infrastructure** — the test suite feeds JSON fixtures straight into the engine.
4. **The agent can't corrupt money math** — its `calculate_payout` tool *calls* the engine; it cannot reimplement or override it.

## Request flow (file a claim)
1. `POST /api/claims` → routes validates policy + garage (422 with friendly error otherwise).
2. services builds the claim, calls `engine.evaluate(claim, policy, garage, history)`.
3. Result is persisted (status, cached amounts, decision JSON), notifications are appended to the outbox, an audit row records the rule.
4. Response carries the contract fields: `claim_id, status, flags, estimated_payable_inr, missing_documents, notifications, customer_pays_inr`.

## Level 3 containment
`agent/` is a client of the same API surface: tools are read-only wrappers over services + engine, every tool call is audit-logged, output is a **proposal** in `agent_proposals`. The only writes the agent can cause happen after a human presses accept/dismiss. Rejection is never applied or messaged without the human's note.
