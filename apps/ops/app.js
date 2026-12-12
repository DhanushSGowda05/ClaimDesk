// ClaimDesk ops desk — claims queue + detail + guarded actions. Vanilla JS.
// Same design system as the customer app: brand mark, app bar, chips, cards.
const app = document.getElementById('app');
let officer = localStorage.getItem('cd_officer') || null;
let filters = { status: '', sort: 'oldest_update', flag: '', q: '' };
let timer = null;
let currentClaim = null;
const seenUpdatedAt = {}; // claim_id -> status_updated_at at last paint; rows that move re-list with a highlight

const MARK_SVG = `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect width="24" height="24" rx="7" fill="#2563eb"/><path d="M7 12.5l3.2 3.2L17 8.5" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function render(html) { app.innerHTML = html; }
function appBar(mid, right = '') {
  return `<header class="appbar">
    <a href="#" class="brand" onclick="renderQueue();return false" aria-label="ClaimDesk Ops Desk">${MARK_SVG}<b>ClaimDesk</b><span class="appname">Ops</span></a>
    <span class="appbar-id">${mid}</span>
    <nav>${right}</nav>
  </header>`;
}

// ---------- sign-in ----------
function renderLogin() {
  render(`<div class="login"><div class="box">
    <span class="brand">${MARK_SVG}<b>ClaimDesk</b><span class="appname">Ops</span></span>
    <h1>Who's On Shift?</h1>
    <p>Your name goes on every action in the record.</p>
    <input id="name" type="text" placeholder="e.g. Arjun" autofocus aria-label="Your name" spellcheck="false">
    <button class="primary" onclick="signIn()">Open the Desk</button>
  </div></div>`);
  document.getElementById('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') signIn(); });
}
function signIn() {
  const n = document.getElementById('name').value.trim();
  if (!n) return;
  officer = n; localStorage.setItem('cd_officer', n);
  renderQueue();
}

// ---------- the day's queue ----------
const DONE_STATUSES = ['SETTLED', 'REJECTED', 'AUTO_CLOSED', 'WITHDRAWN'];
const isOpen = (c) => !DONE_STATUSES.includes(c.status);
const isDone = (c) => DONE_STATUSES.includes(c.status) ? 1 : 0;
const SORTERS = {
  oldest_update: (a, b) => isDone(a) - isDone(b) || (a.status_updated_at || '').localeCompare(b.status_updated_at || ''),
  newest: (a, b) => isDone(a) - isDone(b) || (b.created_at || '').localeCompare(a.created_at),
  payout: (a, b) => isDone(a) - isDone(b) || (b.estimated_payable_inr || 0) - (a.estimated_payable_inr || 0),
  incident: (a, b) => (b.incident_date || '').localeCompare(a.incident_date || ''),
};
// single source of truth for filter + sort, used by first render and every poll
function applyQueue(claims) {
  if (filters.q) claims = claims.filter((c) => (c.claim_id + c.policy_no).toLowerCase().includes(filters.q.toLowerCase()));
  if (filters.status) claims = claims.filter((c) => c.status === filters.status);
  if (filters.flag) claims = claims.filter((c) => (c.last_decision?.reasons || []).join(' ').toUpperCase().includes(filters.flag) || (c.last_decision || {}).rule === filters.flag);
  return claims.sort(SORTERS[filters.sort] || SORTERS.oldest_update);
}
const ageDays = (c) => c.status_updated_at ? Math.floor((Date.now() - new Date(c.status_updated_at + '+05:30').getTime()) / 86400000) : 0;
// the SLA clock, shown per row
function slaClock(c) {
  const s = STATUS[c.status] || {};
  const age = ageDays(c);
  if (s.sla === 'review') {
    if (age >= 2) return { text: `Overdue · ${age}d past 48h limit`, cls: 'over' };
    return { text: `48h review · ${48 - age * 24 > 0 ? Math.max(1, 2 - age) : 0}d left`, cls: '' };
  }
  if (s.sla === 'docs') {
    if (age >= 15) return { text: `Overdue · ${age - 15}d past 15-day rule`, cls: 'over' };
    return { text: `15-day docs rule · ${15 - age}d left`, cls: '' };
  }
  if (s.sla === 'choice') return { text: 'Awaiting customer', cls: '' };
  if (isDone(c)) return { text: 'Closed', cls: 'done' };
  return { text: 'Awaiting settlement', cls: '' };
}
function queueRow(c) {
  const s = STATUS[c.status] || { label: c.status, chip: 'closed', icon: '📋', short: c.status, stage: c.status };
  const sla = slaClock(c);
  const fresh = seenUpdatedAt[c.claim_id] && seenUpdatedAt[c.claim_id] !== c.status_updated_at ? ' fresh' : '';
  seenUpdatedAt[c.claim_id] = c.status_updated_at;
  return `<tr onclick="openClaim('${c.claim_id}')" class="matter ${isDone(c) ? 'disposed' : ''}${fresh}" tabindex="0" role="button" aria-label="Open claim ${esc(c.claim_id)} — ${esc(s.short)}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openClaim('${c.claim_id}')}" title="Open claim ${esc(c.claim_id)}">
    <td class="no" translate="no">${esc(c.claim_id)}</td>
    <td translate="no">${esc(c.policy_no)}</td>
    <td class="mut">${esc(c.claim_type)}</td>
    <td><span class="chip mini ${s.chip}"><span aria-hidden="true">${s.icon}</span> ${esc(s.short)}</span></td>
    <td class="num">${c.estimated_payable_inr ? fmt(c.estimated_payable_inr) : '—'}</td>
    <td><span class="sla ${sla.cls}">${sla.text}</span></td>
    <td class="mut">${esc((c.status_updated_at || '').slice(5, 10))} · ${esc(s.stage.toLowerCase())}</td>
  </tr>`;
}
async function renderQueue() {
  clearInterval(timer);
  let claims = [];
  try { claims = (await api.get('/api/claims')).claims; } catch {}
  const open = claims.filter(isOpen);
  const shown = applyQueue([...claims]);
  const rows = shown.map(queueRow).join('');

  render(`
  ${appBar('Claims', `<span class="who">On shift: <b>${esc(officer)}</b></span>
    <a href="#" onclick="renderOutbox();return false">Outbox</a>
    <a href="#" onclick="localStorage.removeItem('cd_officer');officer=null;renderLogin();return false">Sign out</a>`)}
  <div class="bar">
    <input id="q" placeholder="Search claim / policy…" value="${esc(filters.q)}" oninput="filters.q=this.value;refreshRows()" aria-label="Search" spellcheck="false">
    <select onchange="filters.status=this.value;refreshRows()" aria-label="Filter by status">
      <option value="">All statuses</option>
      ${Object.keys(STATUS).map((s) => `<option ${filters.status === s ? 'selected' : ''}>${s}</option>`).join('')}
    </select>
    <select onchange="filters.sort=this.value;refreshRows()" aria-label="Sort">
      <option value="oldest_update" ${filters.sort === 'oldest_update' ? 'selected' : ''}>Oldest update first</option>
      <option value="newest" ${filters.sort === 'newest' ? 'selected' : ''}>Newest filings</option>
      <option value="payout" ${filters.sort === 'payout' ? 'selected' : ''}>Highest claim value</option>
      <option value="incident" ${filters.sort === 'incident' ? 'selected' : ''}>Latest incident</option>
    </select>
    <span class="count"><b>${open.length}</b> open · ${shown.length} shown</span>
  </div>
  ${claims.length ? `<table class="board"><thead><tr><th>Claim</th><th>Policy</th><th>Type</th><th>Status</th><th class="r">Est. payout</th><th>SLA</th><th>Last update</th></tr></thead><tbody id="rows">${rows}</tbody></table>
  <p class="footnote">The board refreshes itself every few seconds — a claim that moves briefly highlights. Click any row to open it.</p>` : `
  <div class="empty">The queue is clear. Every claim is closed.<br>Nice work. <span aria-hidden="true">👍</span></div>`}
  `);
  timer = setInterval(async () => { try { await refreshRows(); } catch {} }, 4000);
}
async function refreshRows() {
  // re-fetch and re-render tbody only if we're still on the list screen
  if (!document.getElementById('rows')) return;
  const { claims } = await api.get('/api/claims');
  document.getElementById('rows').innerHTML = applyQueue(claims).map(queueRow).join('');
}

// ---------- claim detail ----------
async function openClaim(id) {
  clearInterval(timer);
  currentClaim = id;
  let d;
  try { d = await api.get(`/api/claims/${encodeURIComponent(id)}`); }
  catch {
    render(`${appBar('Claims')}
      <div class="empty">Could not open claim ${esc(id)}.<br>The desk could not reach the record — try again.</div>`);
    return;
  }
  const c = d.claim, p = d.policy, g = d.garage;
  const s = STATUS[c.status] || { label: c.status, chip: 'closed', icon: '📋', short: c.status, stage: c.status };
  const sla = slaClock(c);
  const reqDocs = { accident: 'RC, Licence, Estimate, Photos', theft: 'RC, Licence, FIR, Keys', flood: 'RC, Photos, Estimate', glass: 'RC, Photos, Estimate' }[c.claim_type] || '';
  const actions = {
    REJECT_RECOMMENDED: `<button class="danger" onclick="act('${c.claim_id}','REJECTED')">Confirm rejection — note required</button>`,
    MANUAL_REVIEW: `<button class="primary" onclick="act('${c.claim_id}','APPROVED')">Approve ${fmt(c.estimated_payable_inr)}</button>
                    <button class="danger" onclick="act('${c.claim_id}','REJECTED')">Reject</button>
                    <button class="ghost" onclick="agentReview('${c.claim_id}')">Ask the copilot to review</button>`,
    SENIOR_REVIEW: `<button class="primary" onclick="act('${c.claim_id}','APPROVED')">Approve ${fmt(c.estimated_payable_inr)}</button>
                    <button class="danger" onclick="act('${c.claim_id}','REJECTED')">Reject</button>
                    <button class="ghost" onclick="agentReview('${c.claim_id}')">Ask the copilot to review</button>`,
    CUSTOMER_CONFIRMATION_PENDING: `<span class="mut">Awaiting the customer's choice (NCB advisory).</span>`,
    FAST_TRACK_APPROVED: `<button class="primary" onclick="act('${c.claim_id}','SETTLED')">Mark settled</button>`,
    APPROVED: `<button class="primary" onclick="act('${c.claim_id}','SETTLED')">Mark settled</button>`,
  }[c.status] || `<span class="mut">Claim closed — no further actions.</span>`;

  const hist = (d.history || []).map((h) => `<tr><td class="at">${esc((h.at || '').slice(0, 16))}</td>
    <td><span class="mini">${esc(h.actor)}</span></td><td class="act">${esc(h.action)}</td>
    <td>${esc(h.from_status || '')}${h.to_status && h.to_status !== h.from_status ? ' → ' + esc(h.to_status) : ''}</td>
    <td class="note">${h.rule || ''} ${esc(safeNote(h.detail))}</td></tr>`).join('');

  render(`
  ${appBar(`<span translate="no">${esc(c.claim_id)}</span>`, `<a href="#" onclick="renderQueue();return false">← Queue</a>`)}
  <div class="detail-head">
    <h2 translate="no">${esc(c.claim_id)}</h2>
    <div><span class="chip ${s.chip}"><span aria-hidden="true">${s.icon}</span> ${esc(s.stage)}</span> &nbsp; <span class="sla ${sla.cls}">${sla.text}</span></div>
  </div>
  <div class="cols">
  <div class="col">
    <div class="card"><h3>Policy &amp; Vehicle</h3>
      <table class="kv"><tr><td class="k">Holder</td><td><b>${esc(p.holder_name)}</b></td></tr>
      <tr><td class="k">Vehicle</td><td>${esc(p.make_model)} · <span translate="no">${esc(p.reg_no)}</span></td></tr>
      <tr><td class="k">Policy</td><td><span translate="no">${esc(p.policy_no)}</span> · ${esc(p.start_date)} → ${esc(p.end_date)} ${new Date(p.end_date) >= new Date(c.incident_date) && new Date(p.start_date) <= new Date(c.incident_date) ? '<span class="pass">active on incident date</span>' : '<span class="fail">not active on incident date</span>'}</td></tr>
      <tr><td class="k">IDV</td><td class="num">${fmt(p.idv_inr)}</td></tr>
      <tr><td class="k">NCB</td><td>${p.ncb_percent}% (${fmt(d.decision?.ncb_at_stake_inr || 0)} at stake)</td></tr>
      <tr><td class="k">Zero-dep</td><td>${p.zero_dep_addon ? 'yes' : 'no'}</td></tr></table></div>
    <div class="card"><h3>Incident</h3>
      <p class="prose">${esc(c.description || '—')}</p>
      <div class="kv"><span class="k">Incident</span><span>${esc(c.incident_date)}</span></div>
      <div class="kv"><span class="k">Reported</span><span>${esc(c.reported_at)}</span></div>
      <div class="kv"><span class="k">Garage</span><span>${esc(g ? g.name : '?')} ${g?.network ? '<span class="pass">· network</span>' : '<span class="pending">· non-network</span>'}</span></div></div>
    <div class="card"><h3>Documents <span class="mut small">(${esc(reqDocs)})</span></h3>
      ${(c.documents_submitted || []).map((x) => `<div class="kv"><span class="k">${DOC_NAMES[x] || esc(x)}</span><span class="pass">on file</span></div>`).join('')}
      ${(d.missing_documents || []).map((x) => `<div class="kv"><span class="k">${DOC_NAMES[x] || esc(x)}</span><span class="pending">missing</span></div>`).join('') || '<div class="kv"><span class="k">All required documents</span><span class="pass">on file</span></div>'}</div>
    <div class="card"><h3>Estimate Lines</h3>
      ${(c.estimate || []).map((l) => `<div class="kv"><span>${esc(l.item)} <span class="mut">(${esc(l.part_type)})</span></span><b class="num">${fmt(l.amount_inr)}</b></div>`).join('') || '<p class="prose muted">No estimate lines.</p>'}</div>
  </div>
  <div class="col">
    <div class="card plate"><h3>Engine Decision</h3>
      <div class="order">${esc(d.decision?.explanation || c.last_decision?.explanation || 'Not evaluated yet')}</div>
      <div class="figs">
        <div><span>Est. payout</span><b>${fmt(c.estimated_payable_inr)}</b></div>
        <div><span>Customer pays</span><b>${fmt(c.customer_pays_inr)}</b></div>
      </div>
      ${d.flags?.length ? `<div class="flags">${d.flags.map((f) => `<span class="flagchip">${FLAG_LABEL[f] || f}</span>`).join(' ')}</div>` : '<div class="flags"><span class="flagchip" style="border-color:#cdeeda;color:var(--ok);background:var(--ok-soft)">NO FLAGS</span></div>'}
    </div>
    <div class="card"><h3>Actions</h3>
      <div class="actions">${actions}</div>
      <label for="note">Note for the record (required for rejections)</label>
      <textarea id="note" rows="2" placeholder="Why this decision is made"></textarea>
    </div>
    <div class="card" id="agentpanel"><h3>AI Copilot</h3>
      <div id="proposals" class="mut" style="font-size:12.5px">Reading the record…</div>
    </div>
    <div class="card"><h3>Notifications</h3>
      ${(d.notifications || []).map((n) => `<div class="kv"><span class="k">${esc((n.created_at || '').slice(0, 16))}</span><span><b>${esc(n.template)}</b> <span class="mut">to ${esc(n.audience)}</span></span></div>`).join('') || '<p class="prose muted">None yet.</p>'}</div>
    <div class="card"><h3>History</h3><table class="orders">${hist || '<tr><td class="note">Empty.</td></tr>'}</table></div>
  </div></div>`);
  loadProposals(id);
}
function safeNote(d) { try { const j = JSON.parse(d); return j.note || j.explanation || (j.reasons || []).join(', ') || (j.added || []).join(', ') || ''; } catch { return ''; } }

// ---------- AI copilot ----------
async function loadProposals(id) {
  const el = document.getElementById('proposals');
  if (!el) return;
  try {
    const { proposals } = await api.get(`/api/claims/${id}/agent-proposals`);
    el.innerHTML = proposals.length ? proposals.map((p) => `
      <div class="proposal">
        <div class="rec">${esc(p.recommendation)} <span class="chip mini ${p.recommendation === 'APPROVE' ? 'approved' : p.recommendation === 'REJECT' ? 'rejected' : 'review'}">${p.status}</span></div>
        <div class="why">${(p.reasons || []).map(esc).join(' · ')}</div>
        <div class="why" style="font-size:11.5px">Clauses: ${(p.clause_refs || []).map(esc).join(', ') || '—'}</div>
        <div class="draft">“${esc(p.draft_message)}”</div>
        <details><summary class="summary">Tool calls (${p.tool_calls.length}) — grounded in the record</summary>
          ${p.tool_calls.map((t) => `<div>· ${esc(t.tool)}(${esc(JSON.stringify(t.args))})</div>`).join('')}</details>
        ${p.status === 'PENDING' ? `<div class="actions" style="margin-top:8px">
          <button class="primary" onclick="proposalDecision(${p.id},'APPLY_APPROVE')">Accept → approve</button>
          <button class="danger" onclick="proposalDecision(${p.id},'APPLY_REJECT')">Accept → reject</button>
          <button class="ghost" onclick="proposalDecision(${p.id},'DISMISS')">Dismiss</button></div>` : ''}
      </div>`).join('') : 'No proposals yet. The copilot investigates claims in review — every tool call is entered in the record.';
  } catch { el.textContent = 'No proposals yet.'; }
}
async function agentReview(id) {
  const el = document.getElementById('proposals');
  el.innerHTML = '<span class="mut" style="font-size:12.5px">The copilot is investigating with its tools…</span>';
  try {
    await api.send('POST', `/api/claims/${id}/agent-review`, {});
    openClaim(id);
  } catch (e) { el.innerHTML = `<span class="fail">Copilot failed: ${esc(e.message || e.error)}</span>`; }
}
async function proposalDecision(pid, action) {
  const note = (document.getElementById('note') || {}).value || '';
  if (!confirm(`Human decision on proposal: ${action}. You stay in control.`)) return;
  try {
    const r = await api.send('POST', `/api/agent/proposals/${pid}/decision`, { action, actor: officer, note });
    if (r.claim_id) openClaim(r.claim_id); else loadProposals(currentClaim);
  } catch (e) { alert(e.message || e.error || 'Could not apply'); }
}

async function act(id, status) {
  const note = (document.getElementById('note') || {}).value || '';
  if (status === 'REJECTED' && !note) return alert('A rejection needs a note for the record and the customer.');
  if (!confirm(`Move ${id} → ${status}?`)) return;
  try {
    await api.send('PATCH', `/api/claims/${id}/status`, { status, note, actor: officer });
    openClaim(id);
  } catch (e) { alert(e.message || e.error || 'Transition not allowed'); }
}

// ---------- outbox ----------
async function renderOutbox() {
  clearInterval(timer);
  let notifications;
  try { ({ notifications } = await api.get('/api/notifications')); }
  catch {
    render(`${appBar('Outbox')}
      <div class="empty">Could not load the outbox.<br>The desk could not reach the record — try again.</div>`);
    return;
  }
  render(`
  ${appBar('Outbox', `<a href="#" onclick="renderQueue();return false">← Queue</a>`)}
  <table class="board"><thead><tr><th>When</th><th>Claim</th><th>Template</th><th>To</th></tr></thead><tbody>
  ${notifications.map((n) => `<tr class="matter ${n.audience === 'ops_lead' ? 'hot' : ''}"><td class="mut">${esc((n.created_at || '').slice(0, 16))}</td>
    <td class="no"><a href="#" onclick="openClaim('${n.claim_id}');return false" translate="no">${esc(n.claim_id)}</a></td>
    <td><b>${esc(n.template)}</b></td><td>${esc(n.audience)}</td></tr>`).join('')}
  </tbody></table>
  <p class="outbox-note">Rejections are never dispatched automatically — an officer confirms first (playbook B4). Highlighted rows went to the ops lead.</p>`);
}

officer ? renderQueue() : renderLogin();
