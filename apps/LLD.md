# LLD.md — ClaimDesk Frontend, Low-Level Design

Low-level design for the two frontend apps (`apps/customer`, `apps/ops`). Companion to
`PRODUCT.md` (product truth) and `DESIGN.md` (visual system). Everything below describes
the code as it exists on the `frontend` branch — file by file, state machine by state machine.

---

## 1. Constraints that shape the design

| Constraint | Consequence in the code |
|---|---|
| Vanilla JS, no build step, no framework | Each app is 4 scripts loaded in order by `index.html`; the render layer is template-string → `app.innerHTML`. No bundler, no imports, all functions live on one global scope per app. |
| Two separate apps, no shared module | `api.js`, `statusmap.js` are **duplicated per app by design**. Only the *design system* (tokens/classes/labels) is shared, by convention, not by import. |
| Backend contract is untouchable (`check_practice.py`) | Frontends translate, never invent: statuses come only from the fixed engine set in `statusmap.js`; transitions are requested, the engine decides. |
| All timestamps are IST-naive strings (`2026-12-12T09:44:40`) | Never `new Date(iso)` without a `+05:30` suffix; all date math goes through the IST helpers in each app (`istNow`/`istDate`/`fmtWhen` customer, `ageDays`/`parseIST` ops). |
| SQLite money is exact | All money renders through `fmt(n)` = `'₹' + n.toLocaleString('en-IN')`, tabular numerals in CSS. Rounding already happened in the engine — the frontend never rounds. |
| Primary viewer is a buildathon judge on a phone | Customer app is a 480px column; every mutation is visible in the ops desk within one 4s poll. |

---

## 2. Module inventory

### 2.1 Customer app (`apps/customer/`)

| File | Responsibility | Depends on |
|---|---|---|
| `index.html` | Shell: `<div id="app">`, `<div id="live">` (aria-live), skip link, `theme-color`, preconnect to `:8000`, font preload. Loads scripts in order. | — |
| `api.js` | `const API = 'http://localhost:8000'` (hardcoded) + `api.get(path)` / `api.send(method, path, body)`. Non-2xx → throws the parsed error body (falls back to `{error:'NETWORK'}`). | — |
| `statusmap.js` | `STATUS` (chip/icon/short/human/next per status), `FLAG_HUMAN`, `DOC_NAMES {name, hint}`, `fmt`. The only place status copy lives. | — |
| `app.js` | All state, rendering, and behavior (see §3). | `api`, `STATUS`, `DOC_NAMES` |
| `style.css` | The canon design system: tokens, app bar, cards, chips, hero, journey stepper, timeline, wizard, motion. | fonts in `assets/fonts/` |

### 2.2 Ops app (`apps/ops/`)

| File | Responsibility | Depends on |
|---|---|---|
| `index.html` | Same shell conventions (no aria-live region; desk context). | — |
| `api.js` | Identical duplicate of the customer client. | — |
| `statusmap.js` | Desk variant of `STATUS`: adds `stage`/`sla` fields, keeps the same `chip/icon/short` values as the customer map so statuses read identically from both vantage points. Plus `FLAG_LABEL`, `DOC_NAMES` (short names), `fmt`. | — |
| `app.js` | All desk state and behavior (see §4). | `api`, `STATUS`, `FLAG_LABEL`, `DOC_NAMES` |
| `style.css` | The same canon tokens at desk density: wide layout, board table, SLA pills, plate card, proposal styling. | fonts in `assets/fonts/` |

---

## 3. Customer app — low-level behavior

### 3.1 State model

All state is module-scope; there is no framework store.

| State | Kind | Purpose |
|---|---|---|
| `store.policy` | localStorage (`cd_policy`) via getter/setter | The identified policy object. Its presence picks the boot screen. Cleared on logout. |
| `identifyState {pno, reg}` | plain object | Survives re-renders of the identify screen (input values would otherwise be wiped by `innerHTML`). |
| `identifyBusy`, `filing` | boolean guards | Double-submit protection for the two mutating requests (`identify()`, `fileClaim()`). |
| `wizard` | plain object | The draft claim: `step 1–5`, `claim_type`, `incident_date`, `description`, `garage_id`, `documents_submitted[]`, `estimate[{item, part_type, amount_inr}]`, `error`, `preview`. |
| `lastHomeSnapshot`, `lastTrackSnapshot` | strings | Snapshot-diff keys so the 6s polls re-render **only on real change** (never clobber the UI mid-tap). |
| `homeTimer`, `trackTimer` | interval handles | Exactly one poller active per screen; both cleared on every navigation. |
| `trackError` | string | Last mutation error to re-render inline on the track screen. |

### 3.2 Screen inventory

| Screen | Render fn | Route trigger |
|---|---|---|
| Identify | `renderIdentify(error)` | boot when no policy; `logout()` |
| Home | `renderHome()` | boot when policy exists; after identify; ← back from wizard/track |
| Wizard (5 steps) | `renderWizard()` | `startWizard()`; `pickType`/`pickGarage`/`nextStep` |
| Result | `renderResult(res)` | success of `fileClaim()` |
| Track | `renderTrack(id)` | claim card tap; "Track My Claim"; poll-change |

The 5-step wizard flow is fixed product truth: type → when/what → garage → documents → estimate.

### 3.3 Data flows

**Boot**: `store.policy ? renderHome() : renderIdentify()`.

**Identify**: `identify()` uppercases/trims both inputs → persists to `identifyState` → guards `identifyBusy` → `GET /api/policies?policy_no&reg_no` → on success stores `policy`, renders Home; on failure re-renders Identify with the error inline.

**Home + poll**: `GET /api/claims?policy_no` → snapshot = `claim_id:status:status_updated_at` join → render claim cards → `setInterval(6s)`: refetch, re-render **iff** snapshot changed. Policy-expired banner when `!policy.active`.

**Wizard**: steps 1–4 collect into `wizard`; step 4's checklist comes from `POST /api/preview` (`missing_documents` merged with already-submitted); step 5 computes a live estimate via `POST /api/preview` (adds `reported_at: istNow()`) and renders payout + depreciation + NCB advisory banner.

**File**: `fileClaim()` — guard `filing` → filter zero-amount estimate lines → `POST /api/claims` with `{...wizard, policy_no, reported_at: istNow()}` → `renderResult(res)`; failure → inline wizard error, button re-enabled.

**Track + poll**: `GET /api/claims/:id` → snapshot = `status:status_updated_at:docs count:history length:payout` → hero + journey + needs/ncb/money/history cards → `setInterval(6s)`: on change, write the human status into `#live` (aria-live) and re-render.

**Mutations from track**: `addDoc(id, doc)` → `POST /api/claims/:id/documents` (re-runs the R1–R8 cascade server-side); `ncbDecision(id, proceed)` → `POST /api/claims/:id/customer-decision`. Both set `trackError` on failure and re-render.

### 3.4 Journey stepper (derivation)

`JOURNEY[status]` maps every engine status to a fixed 5-stage array
`[label, state]` with `state ∈ {done, active, todo, closed}`:

- Filed → Documents → Review → Approved → Settled, with the active stage per status
  (DOCS_PENDING→Documents, MANUAL/SENIOR/CP/RR→Review, FAST_TRACK/APPROVED→Approved, SETTLED→all done)
- Terminal negative states collapse the tail: REJECTED/WITHDRAWN → `…'Closed' closed`; AUTO_CLOSED → `[Filed done, Documents closed]`.
- Rendered by `journeyHTML(status)` as `role="list"` of `.jstage.done|active|todo|closed` (✓ / pulsing dot / ✕ nodes).

### 3.5 Timeline (synthesis rules)

`timelineHTML(history, claim)` builds the story in four steps:

1. **Real events**: audit rows with `action.startsWith('TOOL_CALL:')` filtered out; each row → `toEvent(h)` via the `EVENTS` map (icon + title, per-action `eventDetail(h)` for the sub-line, e.g. STATUS_CHANGE → note or engine rule).
2. **Context anchors**: if the log lacks them, synthesize from the claim's own fields —
   `TRIAGE`-missing → "Claim filed & triaged" (`created_at`, `last_decision.explanation`);
   `DOCUMENTS_ADDED`-missing + docs on file → "Documents received" (doc names, `created_at`);
   `STATUS_CHANGE`-missing + `status_updated_at − created_at > 60s` → "Moved to <short>".
   The 60s guard prevents a spurious "moved" event on a just-filed claim.
3. **Sort** by `at` ascending (string compare works — IST-naive ISO-8601).
4. **Render**: `.tl-item` rows, icon `.tl-node`, last item gets `.latest` (blue highlight + pulse).

Rationale: seeded claims have empty audit logs but real fields; judges must still see a story, never an empty page.

### 3.6 IST-naive time helpers

- `istNow()` = `Date.now() + 5.5h` → `toISOString().slice(0,19)` — the product's "now" format.
- `istDate()` = the IST date (used as the wizard's `max` incident date).
- `fmtWhen(iso)` → `Today · HH:MM` / `Yesterday · HH:MM` / `11 Dec · HH:MM`; day compare is `slice(0,10)` vs IST today/yesterday — never `new Date(iso)` without `+05:30`.

---

## 4. Ops desk — low-level behavior

### 4.1 State model

| State | Kind | Purpose |
|---|---|---|
| `officer` | localStorage (`cd_officer`) | Signed-in officer name; sent as `actor` on every mutation; presence picks boot screen. |
| `filters {status, sort, flag, q}` | plain object | Single source of truth for the queue view; owned by the selects/search box; reapplied on every poll. |
| `timer` | interval handle | 4s queue poll; cleared on every navigation. |
| `seenUpdatedAt {claim_id: status_updated_at}` | map | Detects rows that moved since the previous paint → `.fresh` highlight class. |
| `currentClaim` | string | Which claim detail is open (used by proposal decisions to reload). |

### 4.2 Queue pipeline

`renderQueue()` / `refreshRows()`:
`GET /api/claims` → `applyQueue(claims)`:
1. text filter `q` over `claim_id + policy_no`,
2. status filter, flag filter (over `last_decision.reasons` + `rule`),
3. sort by `SORTERS[filters.sort]` — all sorters float open claims above done ones
   (done = SETTLED/REJECTED/AUTO_CLOSED/WITHDRAWN).

`refreshRows()` replaces **only `tbody#rows`** (inputs/focus survive); it early-returns if the tbody is gone (navigated away). 4s interval.

### 4.3 SLA clock (`slaClock(c)`)

Pure derivation from `status` + `status_updated_at` (age in IST days via `ageDays`):

| Status class | Output |
|---|---|
| `sla: 'review'` | `48h review · Nd left`; **age ≥ 2d** → `Overdue · Nd past 48h limit` (red pill) |
| `sla: 'docs'` | `15-day docs rule · Nd left`; **age ≥ 15d** → `Overdue · Nd past 15-day rule` (red pill) |
| `sla: 'choice'` | `Awaiting customer` |
| done | `Closed` |

### 4.4 Claim detail (`openClaim(id)`)

`GET /api/claims/:id` → app bar + two-column card grid:
left = Policy & Vehicle, Incident, Documents, Estimate Lines;
right = **Engine Decision** (the one tinted card: explanation + payout/customer-pays figures + flag chips), **Actions** (per-status buttons from a status→actions map), **AI Copilot** (async `loadProposals`), Notifications, History.

### 4.5 Guarded mutations

| Action | Guard |
|---|---|
| `act(id, status)` — `PATCH /api/claims/:id/status` | `REJECTED` requires a non-empty note (else alert); `confirm()` on every transition; server-side `ALLOWED` map is the real authority. |
| `proposalDecision(pid, action)` — `POST /api/agent/proposals/:id/decision` | `confirm()` ("Human decision… You stay in control"); officer + note attached. |
| `agentReview(id)` — `POST /api/claims/:id/agent-review` | Read-only trigger; copilot writes only proposal rows — a human must apply/dismiss them. |

### 4.6 Copilot panel

`loadProposals(id)` → `GET /api/claims/:id/agent-proposals` → renders each proposal: recommendation + status chip, reasons, clause refs, the drafted customer message, a `<details>` of the grounded tool calls, and (when `PENDING`) Accept→approve / Accept→reject / Dismiss buttons.

---

## 5. API surface used by the frontends

(Contract owned by `backend/routes/index.js`; listed here for traceability.)

| Endpoint | Method | Caller | Notes |
|---|---|---|---|
| `/api/policies?policy_no&reg_no` | GET | customer identify | → `{policy}` incl. `holder`, `vehicle`, `active` |
| `/api/claims?policy_no` | GET | customer home | policy's claims |
| `/api/claims` | GET | ops queue | all claims |
| `/api/claims` | POST | customer wizard | body = wizard draft + `policy_no` + `reported_at`; engine triages → status/payout/missing docs |
| `/api/claims/:id` | GET | both | `{claim, policy, garage, flags, missing_documents, decision, breakdown, notifications, history}` |
| `/api/claims/:id/documents` | POST | customer track | re-runs full cascade; SLA clocks restart |
| `/api/claims/:id/customer-decision` | POST | customer NCB card | `{proceed: bool}` |
| `/api/claims/:id/status` | PATCH | ops actions | guarded server-side by `ALLOWED` |
| `/api/claims/:id/agent-proposals` | GET | ops copilot | proposals + tool calls |
| `/api/claims/:id/agent-review` | POST | ops "Ask the copilot" | triggers a read-only review pass |
| `/api/agent/proposals/:id/decision` | POST | ops copilot | human apply/dismiss |
| `/api/preview` | POST | customer wizard 4–5 | dry-run of the engine (missing docs, estimate, NCB advisory) |
| `/api/garages` | GET | customer wizard 3 | network/non-network |
| `/api/notifications` | GET | ops outbox | dispatched messages |

## 6. Design system (both apps)

**Tokens** (`:root` in both `style.css` files, kept in lockstep):
`--bg #f4f6fa · --card #fff · --ink #0f172a · --muted #5b6b83 · --faint #8595ab · --accent #2563eb · --accent-deep #1d4ed8 · --accent-soft #eaf1fe · --ok/-warn/-bad` (+`-soft`/`-line` pairs) `· --line #e6eaf2 · --line-strong #d3dbe8 · --radius 16px · --shadow-sm/md`.

**Shared class vocabulary** (identical semantics in both apps): `.appbar` (sticky, blurred, brand mark), `.card`, `.chip` (+ `.mini` and the six status tints `approved/review/hold/docs/choice/rejected/closed`), `.primary/.danger/.ghost` buttons, `.kv`, `.muted/.small/.mut`, `.num/.amount`, `:focus-visible` 2px accent outline everywhere.

**Status → chip mapping** (identical labels in both `statusmap.js` files): DOCS_PENDING `📄 Documents needed`, MANUAL_REVIEW `🔍 Officer review`, SENIOR_REVIEW `🔍 Senior review`, CP `🤔 Customer's choice`, FAST_TRACK `⚡ Fast-tracked`, APPROVED `✅ Approved`, SETTLED `🏁 Settled`, RR `⏸️ Senior check`, REJECTED `❌ Rejected`, AUTO_CLOSED `🌙 Closed`, WITHDRAWN `👋 Withdrawn`.

**Motion** — all compositor-only (`transform`/`box-shadow`/`opacity`), all inside
`@media (prefers-reduced-motion: no-preference)`: customer `arrive`/`pop`/`pulse` (journey + timeline active nodes); ops `relist` (moved-row highlight).

## 7. Cross-cutting rules

1. **Escape everything** — every interpolated value passes through `esc()`; IDs additionally get `translate="no"`.
2. **Never clobber mid-tap** — snapshot-diff polling (customer) and tbody-only refresh (ops).
3. **Exactly one timer** per screen; all timers cleared on navigation.
4. **Errors inline, never blocking** — no `alert()` for validation on customer (inline `.error` / `trackError`); ops uses `alert()` only for guarded-mutation confirmations; failed fetches keep last-good UI.
5. **IST-naive only** — all time math via the helpers; never `new Date(naiveString)` without `+05:30`.
6. **Money exact** — render via `fmt`, tabular numerals, no client rounding.
7. **Humans decide** — rejection needs a note; copilot proposals are never auto-applied.

## 8. Known non-goals

- No routing library, no deep links — navigation is function calls (buildathon scope).
- No shared JS module between apps — duplication of `api.js`/`statusmap.js` is deliberate.
- No offline mode — polls fail silently and keep the last-good render.
- No i18n — en-IN copy only.
