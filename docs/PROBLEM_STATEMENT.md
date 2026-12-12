# Problem Statement — ClaimDesk

Build an AI-assisted car-insurance claims product for **SureDrive Insurance** (fictitious) as part of the ACKO AI-led Buildathon.

## The problem
Car insurance claims today are opaque: customers file a claim and hear nothing for days; claims officers triage by hand into queues nobody trusts. The brief asks for one shared truth — a **customer app** and an **ops app** on top of **one backend + one database** — where a claim filed in one app is instantly visible in the other.

## Deliverable levels
- **Level 1 (50%)** — two frontends + backend + SQLite: file a claim, see it in the ops queue, statuses move, data survives restarts, reset returns to seed.
- **Level 2 (30%)** — a **pure rules engine** (no LLM): payout math (Part A), fraud/risk flags (B2), triage rules R1–R8 (B3), notification outbox (B4), SLA automation S1–S3 (B5). Scored by a hidden-claims checker against the judges' API contract (`check_practice.py` is the practice version).
- **Level 3 (20%)** — an AI agent, only after the PO's emailed go-ahead. Must act only through tools, never approve/reject on its own; rejections are never auto-sent.

## Hard constraints
- No customer/ops toggle — genuinely two apps.
- One shared database, not one per app.
- Level 2 engine must not call an LLM.
- Rejections always require human confirmation.
- README with ≤ 3 run commands; decision log; unedited AI session logs.
