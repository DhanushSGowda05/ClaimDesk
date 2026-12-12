# DESIGN.md — ClaimDesk frontends

Two separate static apps sharing **one design system** (user-confirmed unification, Dec 2026 — supersedes the earlier two-worlds decision). No shared module, no build step; each app hardcodes `API = 'http://localhost:8000'` in its own `api.js`. Identical tokens, type, chips and brand; the only difference is density — a phone column vs a wide desk board.

## Customer app — the category standard (canon, quality bar: ACKO)

Chosen deliberately over any signature world. The polish is the identity.

- **Tokens**: `--bg #f4f6fa · --card #ffffff · --ink #0f172a · --muted #5b6b83 · --accent #2563eb (interactive work only) · --ok #15803d / --warn #b45309 / --bad #dc2626 (state meaning only) · --radius 16px`.
- **Type**: Inter (self-hosted variable, `assets/fonts/inter-*.woff2`), 15px base, headings 800/-0.02em, `text-wrap: balance`. All money in `font-variant-numeric: tabular-nums`, `en-IN` grouping.
- **Anatomy**: sticky blurred app bar; white cards on cool near-white with soft two-layer shadows; pill status chips (color-tinted, never decorated); full-width primary button with inner highlight.
- **Track screen (the engagement core)**: a tinted **status hero** (icon + plain-words status + what-happens-next + "Updated Today · HH:MM"); a horizontal **journey stepper** (Filed → Documents → Review → Approved → Settled) where done stages are filled blue checks, the active stage is a pulsing ring, and closed claims end in a red ✕; a **visual timeline** — icon nodes on a connecting line, latest event highlighted and pulsing, relative IST times ("Today · 09:41", "Yesterday", "11 Dec · 12:00"). The timeline prefers real audit events and fills in the context anchors the log omits (filed, documents on file, last stage move) so a seeded claim still reads as a story.
- **Motion**: journey/timeline active node pulse, wizard progress fill, result check pop — all compositor-only, all behind `prefers-reduced-motion`.
- **States**: `:focus-visible` everywhere (2px accent outline), inline wizard errors (never `alert()`), disabled+aria-busy submit buttons while requests are in flight, guarded fetches with recovery copy, `aria-live` region announcing status changes on the track screen.
- **Copy**: plain-words statuses from `statusmap.js`; the five-step wizard flow is fixed product truth.

## Ops desk — the same canon, at desk density

One system with the customer app (user-confirmed unification). A claims desk, not a themed artifact.

- **Tokens**: identical to the customer app — `--bg #f4f6fa · --card #ffffff · --ink #0f172a · --muted #5b6b83 · --accent #2563eb` (all interactive work) · ok/warn/bad state tints · `--radius 16px`.
- **Type**: Inter only (self-hosted variable, `assets/fonts/inter-*.woff2`), 14.5px base, uppercase 11px table headers, tabular numerals for claim IDs and money.
- **Anatomy**: same sticky blurred app bar with the same blue-check brand mark ("ClaimDesk Ops"); the queue table and every detail section are white cards with the same border/shadow/chips as the customer app. Status chips are the *same* `chip` classes as the customer app (`📄 Documents needed`, `⚡ Fast-tracked`…) — statuses read identically from either vantage point.
- **Desk-specific**: the SLA clock per row (amber while counting, red pill when overdue); the engine decision as the one tinted card — blue `--accent-soft`, mirroring the customer status hero; a claim that moves between 4s polls briefly highlights (`relist`, reduced-motion aware); `translate="no"` on claim/policy IDs.
- **States**: `:focus-visible` everywhere (2px accent outline), keyboard-operable rows, rejection requires a note (guarded), confirm dialogs on every state change, copilot proposals are accept/dismiss only.
- **Copy**: plain claims vocabulary, matching the customer app — claims not matters, History, Notifications, Outbox. The copilot proposes, humans decide (buttons say so).

## Shared hard rules (both apps)

- Statuses come only from the fixed engine set in `statusmap.js`; frontends translate, never invent transitions.
- Rejections require a human + a note; the copilot proposes, humans decide (buttons say so).
- All timestamps IST-naive strings (`istNow()` in customer); rupee figures `toLocaleString('en-IN')`.
- Semantic HTML: real tables/buttons/labels, keyboard-operable rows, aria-labels where no visible label exists.
- Self-hosted fonts — no runtime network dependency beyond the API.

## Provenance

Review captures in `.impeccable/review/` (`desktop.png`, `mobile.png`, `ops-cause-list.jpeg` — the ops capture now shows the unified canon desk). Direction contracts in `.impeccable/surfaces/`. Decision sketches in `.impeccable/mocks/decision/` (historical: `customer-canon.html` and `ops-cause-list.html` were the originally chosen worlds; the ops desk was later unified onto the canon system by user decision, Dec 2026).
