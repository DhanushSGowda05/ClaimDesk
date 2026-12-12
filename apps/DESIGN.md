# DESIGN.md — ClaimDesk frontends

Two separate static apps, two deliberately separate visual worlds (user-confirmed standing commitment, see PRODUCT.md). No shared module, no build step; each app hardcodes `API = 'http://localhost:8000'` in its own `api.js`.

## Customer app — the category standard (canon, quality bar: ACKO)

Chosen deliberately over any signature world. The polish is the identity.

- **Tokens**: `--bg #f4f6fa · --card #ffffff · --ink #0f172a · --muted #5b6b83 · --accent #2563eb (interactive work only) · --ok #15803d / --warn #b45309 / --bad #dc2626 (state meaning only) · --radius 16px`.
- **Type**: Inter (self-hosted variable, `assets/fonts/inter-*.woff2`), 15px base, headings 800/-0.02em, `text-wrap: balance`. All money in `font-variant-numeric: tabular-nums`, `en-IN` grouping.
- **Anatomy**: sticky blurred app bar; white cards on cool near-white with soft two-layer shadows; pill status chips (color-tinted, never decorated); full-width primary button with inner highlight.
- **Track screen (the engagement core)**: a tinted **status hero** (icon + plain-words status + what-happens-next + "Updated Today · HH:MM"); a horizontal **journey stepper** (Filed → Documents → Review → Approved → Settled) where done stages are filled blue checks, the active stage is a pulsing ring, and closed claims end in a red ✕; a **visual timeline** — icon nodes on a connecting line, latest event highlighted and pulsing, relative IST times ("Today · 09:41", "Yesterday", "11 Dec · 12:00"). The timeline prefers real audit events and fills in the context anchors the log omits (filed, documents on file, last stage move) so a seeded claim still reads as a story.
- **Motion**: journey/timeline active node pulse, wizard progress fill, result check pop — all compositor-only, all behind `prefers-reduced-motion`.
- **States**: `:focus-visible` everywhere (2px accent outline), inline wizard errors (never `alert()`), disabled+aria-busy submit buttons while requests are in flight, guarded fetches with recovery copy, `aria-live` region announcing status changes on the track screen.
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
