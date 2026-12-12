# Product note: ClaimDesk

Name: Dhanush S Gowda

## 1. Who I'm building for

**The customer:** Neha, 34, reversing out of a parking spot, crunches her rear bumper.
It's a bad day — maybe the worst of her month. She doesn't know what "zero-dep" means,
which papers matter, or when she'll see money. Industry data: 39% of claimants end up
chasing their insurer for updates; the #1 satisfaction killer isn't a low payout, it's
*not knowing what's happening*. She has 3 minutes of patience, on a phone, standing
next to a damaged car.

**The ops person:** Arjun, on claim #200 of the day. Every claim so far was triaged by
hand, every document checked by eye, small claims stuck behind complex ones. Industry
data: 82% of insurers say outcomes depend on *which* adjuster picks up the claim.
He needs the queue to tell him what's urgent, and the engine to do the arithmetic.

## 2. My bet

**Both sides see the same truth.** A typical claim form collects information and goes
dark; the customer then discovers depreciation, the deductible, and the missing FIR
one painful phone call at a time. ClaimDesk computes everything up front and refuses
to hide it: at filing, the customer sees the payout estimate, *their* share of the
bill, and why (depreciation/deductible math); if claiming would cost more in lost
no-claim bonus than it pays (R6), the app says so and lets them decide. Every engine
decision shows its rule and reasons in the ops desk ("R7: payout ₹6,750 ≤ ₹25,000,
network garage → fast track") — and the same reasoning, in plain words, on the
customer's timeline. Where you'll see it: the live payout preview in the filing
wizard, the NCB advisory card, and the decision card on every ops claim.

## 3. My two screens

```
CUSTOMER (phone)                      OPS (desktop)
┌───────────────────────────┐        ┌─────────────────────────────────────────────┐
│ We estimate you'll receive │        │ Queue (13 open · 3 need attention)          │
│        ₹6,750              │        │ ┌─────────────────────────────────────────┐ │
│ Your part of the bill      │        │ │CL-0116 Theft SENIOR_REVIEW 🚩+4d ⚠SLA  │ │
│        ₹5,250              │        │ │CL-0115 Accident MANUAL_REVIEW 🚩 48h   ⚠ │ │
│ ─ plastic −₹3,500         │        │ │CL-0112 Glass DOCS_PENDING 📄 needs FIR │ │
│ ─ paint   −₹750           │        │ └─────────────────────────────────────────┘ │
│ ─ deductible −₹1,000      │        │ Claim detail:                                │
│ ⚠ Claiming resets your    │        │ "R4: theft → SENIOR_REVIEW"                 │
│   NCB, worth ₹4,000       │        │ policy·vehicle·docs·estimate·history·why    │
│ [File my claim]           │        │ [Approve ₹X] [Reject (needs note)] [+Note]   │
└───────────────────────────┘        └─────────────────────────────────────────────┘
  most important: honest money math    most important: what + why, before anything else
  before she commits                   ↑ the engine's own words, not a black box
```

## 4. My assumptions

1. **"Payout" in HIGH_VALUE and R6 (NCB advisory) = final net payable** — after
   depreciation and the ₹1,000 deductible. Proof: practice claim PC-7 (payout ₹3,300
   pre-deductible ₹4,300; expected NCB_ADVISORY only makes sense net of deductible).
2. **Triage re-runs when missing documents are added.** The playbook is silent, but
   without re-triage the SLA job sends reminders (and auto-closes) claims whose
   documents are complete — the automation would contradict reality. Engine is a pure
   function, so re-running is safe and idempotent.
3. **`estimated_payable_inr` is always the computed estimate** for any status except
   REJECT_RECOMMENDED (R1/R2 explicitly set payout 0) — verified against
   practice_expected.json (DOCS_PENDING and REVIEW claims carry non-zero estimates).
   Boundary words read literally: "less than 15 days" = strict, "₹25,000 or less" = inclusive, "within 3 days" = inclusive.

## Plan

Engine + API contract first (scored core, testable headless) → ops queue → customer
wizard + track → SLA job → polish. Level 3 only after PO go-ahead; leaning 3A
(customer filing assistant) because the customer is the primary user and grounded
filing is where AI helps most.

## Cuts (deliberate)

No auth (customer = policy+reg identification, ops = shift-name audit actor; OTP in
production). No file uploads (contract models documents as types). No renewal/purchase
flow (claims desk only; expired-policy holders get a phone pointer — claims-to-sales
crosstalk invites retroactive-cover abuse). No real message sending (outbox only, per B4).
