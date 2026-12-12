# PRODUCT.md — ClaimDesk (frontends)

> Lives in `apps/` because this session owns only the frontend worktree branch. Product truth is derived from `docs/` on main; this file is the frontend's copy for design work.

## What this is

ClaimDesk is an AI-assisted car-insurance claims product for **SureDrive Insurance** (fictitious), built for the ACKO AI-led Buildathon. One backend, one SQLite database, and **two genuinely separate static frontends**:

- **Customer app** (`:3000`) — a driver who just had an accident files and tracks a claim. Mobile-first, used once or twice in a claim's life, often stressed, standing at the roadside or in a garage.
- **Ops desk** (`:3001`) — a SureDrive claims officer works a queue all day: triage, review, approve/reject, monitor SLA risk, read the AI copilot's proposals. Human confirmations are mandatory for every rejection.

## The mechanism the product must prove

One shared truth: a claim filed in the customer app is instantly visible in the ops desk, with a pure rules engine computing payout math, risk flags, triage and SLA clocks deterministically, and an AI copilot that only investigates and proposes — humans decide.

## Audience scenes

- **Customer:** Indian car owner, phone in hand, maybe mid-crisis. Plain-words statuses, rupee amounts, no jargon, no account signup — policy number + registration identifies them. They want to know: is my claim moving, what do you need from me, how much will I get.
- **Officer:** at a desk, scanning dozens of claims. Wants the riskiest claim first, full evidence on one screen, an audit trail they trust, and never an accidental decision.

## Hard product rules (never violated by any frontend change)

- Two separate apps, no shared module; each hardcodes `API = 'http://localhost:8000'`.
- No build step, no framework — plain HTML/CSS/JS served by `apps/server.js`.
- Statuses are fixed engine states (DOCS_PENDING → … → SETTLED/REJECTED/AUTO_CLOSED/WITHDRAWN); the frontends map them to human words, never invent transitions.
- Rejections always require a human and a note; the copilot can only propose.
- All money is INR formatted for Indian locale; timestamps are IST-naive strings.
- Claims survive restarts; documents added re-run the engine (status may move).

## What success looks like

A judge (or user) files a claim on their phone and, seconds later, watches it appear and progress in the ops desk — and the two interfaces feel like one honest product from two vantage points, not a demo.

## Standing design commitments (user-confirmed)

- **One shared design system across both apps** (supersedes the earlier two-worlds decision; user-confirmed Dec 2026): both apps use the canon system — identical tokens (`--bg #f4f6fa`, one blue accent, Inter, pill chips, white cards, 16px radius). The only difference is density: the customer app is a phone column, the ops desk a wide two-column board.
- **Craft bar: the category standard.** Chosen deliberately over any signature world; its benchmark is **ACKO's app**. Conventions embraced at full fidelity, no irony, no smuggled quirk.
- **Ops-specific accents kept**: SLA clock in amber (red when overdue), the engine decision as a blue-tinted card mirroring the customer status hero.

