# DESIGN.md — ClaimDesk frontends

Two separate static apps, two deliberately separate visual worlds (user-confirmed standing commitment, see PRODUCT.md). No shared module, no build step; each app hardcodes `API = 'http://localhost:8000'` in its own `api.js`.

## Customer app — the category standard (canon, quality bar: ACKO)

Chosen deliberately over any signature world. The polish is the identity.

- **Tokens**: `--bg #f6f8fb · --card #ffffff · --ink #0f172a · --muted #64748b · --accent #2563eb (interactive work only) · --ok #15803d / --warn #b45309 / --bad #dc2626 (state meaning only) · --radius 14px`.
- **Type**: Inter (self-hosted variable, `assets/fonts/inter-*.woff2`), 15px base, headings 800/-0.02em. All money in `font-variant-numeric: tabular-nums`, `en-IN` grouping.
- **Anatomy**: white cards on cool near-white; pill status chips (color-tinted, never decorated); full-width primary button; one motion moment (banner `arrive` keyframe) behind `prefers-reduced-motion`.
- **States**: `:focus-visible` everywhere (2px accent outline), inline wizard errors (never `alert()`), disabled+aria-busy submit buttons while requests are in flight, guarded fetches with recovery copy.
- **Copy**: plain-words statuses from `statusmap.js`; the five-step wizard flow is fixed product truth.

## Ops desk — The Cause List (court cause-list world)

The claims queue as a court's day board. Assigned by roll, user-confirmed.

- **Tokens**: `--paper #f4efe3 · --paper-raise #fdfaf2 · --ink #211c15 · --ink-soft #5c5342 · --rule #d9d1bd · --green #166534 · --red #991b1b · --amber #92600a · --plate #21382b (the only colored panel)`.
- **Type**: Source Serif 4 (self-hosted variable, `assets/fonts/source-serif-4-*.woff2`; italics synthesized from the upright variable file) for matter rows, listings, orders; Inter for controls and labels.
- **Signature**: stage-code stamps (DR · MR · SR · CP · FT · AP · RR · RJ · ST · AC · WD) in a key rail under the masthead; the SLA clock rendered as an italic amber **next listing** column — bold red when overdue ("OVERDUE · Nd past 48h limit / 15-day rule"); disposed matters dimmed and struck in red ink.
- **Quarantined color**: the engine's decision is the single deep-green plate on the screen; everything else is paper and ink.
- **Motion**: one re-list highlight — rows whose `status_updated_at` changed between 4s polls shade in briefly (`relist` keyframe, reduced-motion aware).
- **Vocabulary**: masthead "The Cause List — SureDrive Claims Desk", matters not claims, "Orders of the record" (audit trail), "Correspondence" (notifications), rejection note "for the record".

## Shared hard rules (both apps)

- Statuses come only from the fixed engine set in `statusmap.js`; frontends translate, never invent transitions.
- Rejections require a human + a note; the copilot proposes, humans decide (buttons say so).
- All timestamps IST-naive strings (`istNow()` in customer); rupee figures `toLocaleString('en-IN')`.
- Semantic HTML: real tables/buttons/labels, keyboard-operable rows, aria-labels where no visible label exists.
- Self-hosted fonts — no runtime network dependency beyond the API.

## Provenance

Review captures in `.impeccable/review/` (`desktop.png`, `mobile.png`, `ops-cause-list.jpeg`). Direction contracts in `.impeccable/surfaces/`. Decision sketches in `.impeccable/mocks/decision/` (chosen: `customer-canon.html`, `ops-cause-list.html`).
