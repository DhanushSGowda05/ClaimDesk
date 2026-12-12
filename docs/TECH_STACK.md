# Tech Stack — ClaimDesk

Chosen for build-speed and zero-friction running, per the buildathon clock. Every choice is defensible in the viva.

| Layer | Choice | Why this over the alternative |
|---|---|---|
| Backend | **Node.js 24 + Express 4** | One language across the stack; Express is the smallest step from "HTTP handler" to "product". FastAPI was considered; rejected to keep a single language. |
| Database | **SQLite via better-sqlite3** (WAL mode) | Embedded, file-based (data survives restart by construction), synchronous API makes transactions trivial. Postgres would add a service to install/run — violates the 3-command constraint. |
| Frontends | **Vanilla-JS static SPAs** (no framework, no build step) | At T-2h to freeze, zero build tooling beats component ergonomics. Served by a 30-line static file server (`apps/server.js`). React/Vite were deliberately deferred (decision log #9). |
| Rules engine | **Plain CommonJS modules, zero dependencies** | Purity requirement of Level 2: no framework magic, fully inspectable math. |
| Tests | **node:test** (built-in runner) | No test framework to install; 18 tests over the engine + SLA run in <100ms. |
| LLM (Level 3 only) | OpenAI-compatible gateway (`https://lpu-hack.ackodev.com/openai`), model `vultr/glm-5.3-flash`, temperature 0 | The hackathon's provided gateway. The agent uses a plain `TOOL_CALL:` text protocol instead of vendor function-calling APIs — works with any model and is fully visible in the audit trail. |
| Styling | Hand-rolled CSS (design tokens as CSS variables) | Full control, no Tailwind CDN dependency at demo time. |

## Ports
- `:3000` customer app · `:3001` ops desk · `:8000` backend + SQLite.

## Not used (deliberate scope cuts)
- No auth framework — customer identified by policy number + registration; ops actor is a shift name on the audit trail.
- No file uploads — documents are types per the judges' contract.
- No real message sending — outbox only.
- No Docker/CI — the run commands must work on a fresh machine, nothing more.
