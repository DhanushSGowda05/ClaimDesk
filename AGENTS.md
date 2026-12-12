# AGENTS.md — ClaimDesk

Car-insurance claims product for a buildathon: two static frontends, one Express backend, one SQLite DB. Judges score via `check_practice.py` against hidden claims — that contract is untouchable.

## Commands (exact)

```bash
# backend (only package with node_modules)
cd backend && npm install && node server.js        # :8000, seeds DB only if claims table empty
node apps/server.js apps/customer 3000             # customer app (any static server works)
node apps/server.js apps/ops 3001                   # ops desk

cd backend && node --test "tests/*.test.js"                     # all 18 tests (<100ms)
cd backend && node --test --test-name-pattern "practice PC-1" tests/engine.test.js  # single test
python3 check_practice.py http://localhost:8000     # judges' checker — root of repo, NOT in data/
```

**A change is not done until `node --test` passes AND `check_practice.py` prints `PRACTICE: 7/7 claims match`.** Run both from repo root.

## Architecture facts that are not in filenames

- `backend/engine/` and `backend/sla/evaluate.js` are **pure**: plain objects in → decision out. No `require` of db/services, no `new Date()`, no LLM. `now` is always a parameter. Level 2 scoring depends on this — do not add I/O there.
- Rounding happens **once, at the end** of payout math (`Math.round`), never per-line.
- All timestamps are **IST-naive strings** stored exactly as received. All date/hour math goes through `ts()` in `backend/engine/depreciation.js`. Never pass timestamps to `new Date()` inside the engine.
- Boundary readings (strict vs inclusive on R1–R8, B2, S1–S3) are **locked in `DECISION_LOG.md`** — treat that file as the spec for ambiguities, and append (never rewrite) entries.
- `POST /api/claims/:id/documents` re-runs the full R1–R8 cascade and resets `status_updated_at` (SLA clocks restart). This is deliberate (decision log #1).
- Seed claims carry no cached engine output; `GET /api/claims/:id` recomputes flags/missing/payout fresh for display without mutating stored state.
- SLA_BREACH is reported by `run-sla` on every run (S3 is stateless) but notification/audit fire once per status window (decision log #12).

## Operational gotchas

- **Do not seed on boot unconditionally.** `backend/server.js` calls `reset()` only when the claims table is empty — data must survive restarts (Level 1 requirement). Removing that guard re-introduces a shipped bug.
- `data/claimdesk.db` is gitignored; `backend/db/seed.js` recreates it from `data/seed_claims.json`. `POST /api/admin/reset` = exact seed.
- Env overrides (no code changes needed): `PORT`, `CLAIMDESK_DB` (path), `BIFROST_KEY` (LLM), `CLAIMDESK_MODEL`.
- Frontends hardcode `const API = 'http://localhost:8000'` in `apps/*/api.js` (duplicated per app by design — they are separate apps, no shared module).
- Ops status transitions are guarded in `ALLOWED` in `backend/routes/index.js`; rejections require a note (422 otherwise). Rejections are never auto-sent — B4 rule.
- SQLite binds: booleans must be converted to 0/1 before `.run()` (better-sqlite3 throws otherwise).
- `backend/tests/` reads fixtures from `../data/*.json`; `check_practice.py` must sit next to a `data/` folder — keep it at repo root.

## Level 3 agent (`backend/agent/`)

- Only reviews claims in `MANUAL_REVIEW`/`SENIOR_REVIEW`; uses a plain `TOOL_CALL:` text protocol, not vendor function-calling.
- Tools in `agent/tools.js` are **read-only** wrappers over services/engine. The agent's only writes are rows in `agent_proposals`; state changes require `POST /api/agent/proposals/:id/decision` from a human.
- LLM key resolves from `BIFROST_KEY` env, else falls back to reading the OpenCode config — never commit it.

## Git / branches / worktrees

- **Only the main session pushes to GitHub.** Worktree sessions commit locally, never push (public repo is the judges' artifact).
- Worktrees: `frontend` branch owns `apps/`, `backend` branch owns `backend/` + engine docs. Shared files: README/DECISION_LOG — resolve merge conflicts in DECISION_LOG by keeping both entries.
- Worktree backend instance: `PORT=8010 CLAIMDESK_DB=<worktree>/data/dev.db node server.js`.
- Merge to main only after tests + check_practice pass on the branch; no squash/rebase/force-push (buildathon rule).

## Skills

Agent skills live in `.agents/skills/` (installed via skills.sh, pinned in `skills-lock.json`) — frontend design/React/composition/web-guidelines/impeccable and Node backend/API-design/architecture/security/testing. They are project-scoped; sessions in worktrees inherit them because the directory is committed.
