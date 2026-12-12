// ClaimDesk ops desk — "The Cause List": queue + matter detail + guarded actions. Vanilla JS.
const app = document.getElementById('app');
let officer = localStorage.getItem('cd_officer') || null;
let filters = { status: '', sort: 'oldest_update', flag: '', q: '' };
let timer = null;
let currentClaim = null;
const seenUpdatedAt = {}; // claim_id -> status_updated_at at last paint; rows that move re-list with a highlight

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function render(html) { app.innerHTML = html; }

// ---------- sign-in ----------
function renderLogin() {
  render(`<div class="login"><div class="box">
    <div class="brand">ClaimDesk · SureDrive</div>
    <h1>Who's on shift?</h1>
    <p>Your name goes on every order in the record.</p>
    <input id="name" type="text" placeholder="e.g. Arjun" autofocus aria-label="Your name">
    <button class="primary" onclick="signIn()">Open the desk</button>
  </div></div>`);
  document.getElementById('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') signIn(); });
}
function signIn() {
  const n = document.getElementById('name').value.trim();
  if (!n) return;
  officer = n; localStorage.setItem('cd_officer', n);
  renderQueue();
}

// ---------- the day's list ----------
const DONE_STATUSES = ['SETTLED', 'REJECTED', 'AUTO_CLOSED', 'WITHDRAWN'];
const isOpen = (c) => !DONE_STATUSES.includes(c.status);
const isDone = (c) => DONE_STATUSES.includes(c.status) ? 1 : 0;
const SORTERS = {
  oldest_update: (a, b) => isDone(a) - isDone(b) || (a.status_updated_at || '').localeCompare(b.status_updated_at || ''),
  newest: (a, b) => isDone(a) - isDone(b) || (b.created_at || '').localeCompare(a.created_at || ''),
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
// "next listing" = the SLA clock of the cause list
function nextListing(c) {
  const s = STATUS[c.status] || {};
  const age = ageDays(c);
  if (s.sla === 'review') {
    if (age >= 2) return { text: `OVERDUE · ${age}d past 48h limit`, cls: 'over' };
    return { text: `48h review · ${48 - age * 24 > 0 ? Math.max(1, 2 - age) : 0}d left`, cls: '' };
  }
  if (s.sla === 'docs') {
    if (age >= 15) return { text: `OVERDUE · ${age - 15}d past 15-day rule`, cls: 'over' };
    return { text: `15-day docs rule · ${15 - age}d left`, cls: '' };
  }
  if (s.sla === 'choice') return { text: 'Awaiting party', cls: '' };
  if (isDone(c)) return { text: 'Disposed', cls: 'done' };
  return { text: 'Awaiting settlement', cls: '' };
}
function queueRow(c) {
  const s = STATUS[c.status] || { label: c.status, cls: 'docs', code: '··', stage: c.status };
  const listing = nextListing(c);
  const fresh = seenUpdatedAt[c.claim_id] && seenUpdatedAt[c.claim_id] !== c.status_updated_at ? ' fresh' : '';
  seenUpdatedAt[c.claim_id] = c.status_updated_at;
  return `<tr onclick="openClaim('${c.claim_id}')" class="matter ${isDone(c) ? 'disposed' : ''}${fresh}" tabindex="0" role="button" aria-label="Open matter ${esc(c.claim_id)}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openClaim('${c.claim_id}')}" title="Open matter ${esc(c.claim_id)}">
    <td class="no">${esc(c.claim_id)}</td>
    <td>${esc(c.policy_no)}</td>
    <td>${esc(c.claim_type)}</td>
    <td><span class="stage ${s.cls}">${s.code}</span></td>
    <td class="num">${c.estimated_payable_inr ? fmt(c.estimated_payable_inr) : '—'}</td>
    <td class="listing ${listing.cls}">${listing.text}</td>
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
  <div class="masthead">
    <h1>The Cause List <em>— SureDrive Claims Desk</em></h1>
    <nav><span class="who">On shift: <b>${esc(officer)}</b></span>
    <a href="#" onclick="renderOutbox();return false">Outbox</a>
    <a href="#" onclick="localStorage.removeItem('cd_officer');officer=null;renderLogin();return false">Sign out</a></nav>
  </div>
  <div class="key">
    <span><b>DR</b> docs pending</span><span><b>MR</b> manual review</span><span><b>SR</b> senior review</span>
    <span><b>CP</b> customer's choice</span><span><b>FT/AP</b> approved</span><span><b>RR/RJ</b> reject</span>
    <span><b>ST/AC/WD</b> disposed</span><span><i>Next listing</i> = SLA clock · red = overdue</span>
  </div>
  <div class="bar">
    <input id="q" placeholder="Search matter / policy…" value="${esc(filters.q)}" oninput="filters.q=this.value;refreshRows()" aria-label="Search">
    <select onchange="filters.status=this.value;refreshRows()" aria-label="Filter by status">
      <option value="">All stages</option>
      ${Object.keys(STATUS).map((s) => `<option ${filters.status === s ? 'selected' : ''}>${s}</option>`).join('')}
    </select>
    <select onchange="filters.sort=this.value;refreshRows()" aria-label="Sort">
      <option value="oldest_update" ${filters.sort === 'oldest_update' ? 'selected' : ''}>Listed by next hearing (oldest update)</option>
      <option value="newest" ${filters.sort === 'newest' ? 'selected' : ''}>Newest filings</option>
      <option value="payout" ${filters.sort === 'payout' ? 'selected' : ''}>Highest claim value</option>
      <option value="incident" ${filters.sort === 'incident' ? 'selected' : ''}>Latest incident</option>
    </select>
    <span class="count"><b>${open.length}</b> matters listed today · ${shown.length} shown</span>
  </div>
  ${claims.length ? `<table class="board"><thead><tr><th>Matter No.</th><th>Policy</th><th>Type</th><th>Stage</th><th class="r">Claim value</th><th>Next listing</th><th>Last order</th></tr></thead><tbody id="rows">${rows}</tbody></table>
  <p class="footnote">The board re-lists itself every few seconds — a moved matter briefly shades. Click any row to open the matter.</p>` : `
  <div class="empty">The list is clear. Every matter is disposed.<br>Nice work.</div>`}
  `);
  timer = setInterval(async () => { try { await refreshRows(); } catch {} }, 4000);
}
async function refreshRows() {
  // re-fetch and re-render tbody only if we're still on the list screen
  if (!document.getElementById('rows')) return;
  const { claims } = await api.get('/api/claims');
  document.getElementById('rows').innerHTML = applyQueue(claims).map(queueRow).join('');
}

// ---------- matter detail ----------
async function openClaim(id) {
  clearInterval(timer);
  currentClaim = id;
  let d;
  try { d = await api.get(`/api/claims/${encodeURIComponent(id)}`); }
  catch {
    render(`<div class="masthead"><h1>The Cause List</h1><nav><a href="#" onclick="renderQueue();return false">← Back to the list</a></nav></div>
      <div class="empty">Could not open matter ${esc(id)}.<br>The desk could not reach the record — try again.</div>`);
    return;
  }
  const c = d.claim, p = d.policy, g = d.garage;
  const s = STATUS[c.status] || { label: c.status, cls: 'docs', code: '··', stage: c.status };
  const listing = nextListing(c);
  const reqDocs = { accident: 'RC, Licence, Estimate, Photos', theft: 'RC, Licence, FIR, Keys', flood: 'RC, Photos, Estimate', glass: 'RC, Photos, Estimate' }[c.claim_type] || '';
  const actions = {
    REJECT_RECOMMENDED: `<button class="danger" onclick="act('${c.claim_id}','REJECTED')">Confirm rejection — note required</button>`,
    MANUAL_REVIEW: `<button class="primary" onclick="act('${c.claim_id}','APPROVED')">Approve ${fmt(c.estimated_payable_inr)}</button>
                    <button class="danger" onclick="act('${c.claim_id}','REJECTED')">Reject</button>
                    <button class="ghost" onclick="agentReview('${c.claim_id}')">Ask the copilot to review</button>`,
    SENIOR_REVIEW: `<button class="primary" onclick="act('${c.claim_id}','APPROVED')">Approve ${fmt(c.estimated_payable_inr)}</button>
                    <button class="danger" onclick="act('${c.claim_id}','REJECTED')">Reject</button>
                    <button class="ghost" onclick="agentReview('${c.claim_id}')">Ask the copilot to review</button>`,
    CUSTOMER_CONFIRMATION_PENDING: `<span class="side">Awaiting the party's choice (NCB advisory).</span>`,
    FAST_TRACK_APPROVED: `<button class="primary" onclick="act('${c.claim_id}','SETTLED')">Mark settled</button>`,
    APPROVED: `<button class="primary" onclick="act('${c.claim_id}','SETTLED')">Mark settled</button>`,
  }[c.status] || `<span class="side">Matter disposed — no further orders.</span>`;

  const hist = (d.history || []).map((h) => `<tr><td class="at">${esc((h.at || '').slice(0, 16))}</td>
    <td><span class="mini">${esc(h.actor)}</span></td><td class="act">${esc(h.action)}</td>
    <td>${esc(h.from_status || '')}${h.to_status && h.to_status !== h.from_status ? ' → ' + esc(h.to_status) : ''}</td>
    <td class="note">${h.rule || ''} ${esc(safeNote(h.detail))}</td></tr>`).join('');

  render(`
  <div class="detail-head">
    <div><a href="#" class="back" onclick="renderQueue();return false">← The Cause List</a>
      <h2>${esc(c.claim_id)}</h2></div>
    <div class="side"><span class="stage ${s.cls}">${s.code} · ${esc(s.stage)}</span> &nbsp; ${listing.text}</div>
  </div>
  <div class="cols">
  <div class="col">
    <div class="panel"><h3>Policy &amp; vehicle</h3>
      <table class="kv"><tr><td class="k">Holder</td><td><b>${esc(p.holder_name)}</b></td></tr>
      <tr><td class="k">Vehicle</td><td>${esc(p.make_model)} · ${esc(p.reg_no)}</td></tr>
      <tr><td class="k">Policy</td><td>${esc(p.policy_no)} · ${esc(p.start_date)} → ${esc(p.end_date)} ${new Date(p.end_date) >= new Date(c.incident_date) && new Date(p.start_date) <= new Date(c.incident_date) ? '<span class="pass">active on incident date</span>' : '<span class="fail">not active on incident date</span>'}</td></tr>
      <tr><td class="k">IDV</td><td>${fmt(p.idv_inr)}</td></tr>
      <tr><td class="k">NCB</td><td>${p.ncb_percent}% (${fmt(d.decision?.ncb_at_stake_inr || 0)} at stake)</td></tr>
      <tr><td class="k">Zero-dep</td><td>${p.zero_dep_addon ? 'yes' : 'no'}</td></tr></table></div>
    <div class="panel"><h3>Incident</h3>
      <p class="prose">${esc(c.description || '—')}</p>
      <div class="kv"><span class="k">Incident</span><span>${esc(c.incident_date)}</span></div>
      <div class="kv"><span class="k">Reported</span><span>${esc(c.reported_at)}</span></div>
      <div class="kv"><span class="k">Garage</span><span>${esc(g ? g.name : '?')} ${g?.network ? '<span class="pass">· network</span>' : '<span class="pending">· non-network</span>'}</span></div></div>
    <div class="panel"><h3>Documents <span class="sub">(${reqDocs})</span></h3>
      ${(c.documents_submitted || []).map((x) => `<div class="kv"><span class="k">${DOC_NAMES[x] || esc(x)}</span><span class="pass">on file</span></div>`).join('')}
      ${(d.missing_documents || []).map((x) => `<div class="kv"><span class="k">${DOC_NAMES[x] || esc(x)}</span><span class="pending">missing</span></div>`).join('') || '<div class="kv"><span class="k">All required documents</span><span class="pass">on file</span></div>'}</div>
    <div class="panel"><h3>Estimate lines</h3>
      ${(c.estimate || []).map((l) => `<div class="kv"><span>${esc(l.item)} <span class="mut">(${esc(l.part_type)})</span></span><b>${fmt(l.amount_inr)}</b></div>`).join('') || '<p class="prose" style="color:var(--ink-faint)">No estimate lines.</p>'}</div>
  </div>
  <div class="col">
    <div class="panel plate"><h3>The engine's order</h3>
      <div class="order">${esc(d.decision?.explanation || c.last_decision?.explanation || 'Not evaluated yet')}</div>
      <div class="figs">
        <div><span>Est. payout</span><b>${fmt(c.estimated_payable_inr)}</b></div>
        <div><span>Party pays</span><b>${fmt(c.customer_pays_inr)}</b></div>
      </div>
      ${d.flags?.length ? `<div class="flags">${d.flags.map((f) => `<span class="flagchip">${FLAG_LABEL[f] || f}</span>`).join(' ')}</div>` : '<div class="flags"><span class="flagchip" style="border-color:#7c8a72;color:#aab99f">NO FLAGS</span></div>'}
    </div>
    <div class="panel"><h3>Orders</h3>
      <div class="actions">${actions}</div>
      <label>Note for the record (required for rejections)</label>
      <textarea id="note" rows="2" placeholder="Why this order is made"></textarea>
    </div>
    <div class="panel" id="agentpanel"><h3>AI copilot</h3>
      <div id="proposals" class="mut" style="font-size:12.5px">Reading the record…</div>
    </div>
    <div class="panel"><h3>Correspondence</h3>
      ${(d.notifications || []).map((n) => `<div class="kv"><span class="k">${esc((n.created_at || '').slice(0, 16))}</span><span><b>${esc(n.template)}</b> <span class="mut">to ${esc(n.audience)}</span></span></div>`).join('') || '<p class="prose" style="color:var(--ink-faint)">None yet.</p>'}</div>
    <div class="panel"><h3>Orders of the record</h3><table class="orders">${hist || '<tr><td class="note">Empty.</td></tr>'}</table></div>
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
        <div class="rec">${esc(p.recommendation)} <span class="stage ${p.recommendation === 'APPROVE' ? 'pass' : p.recommendation === 'REJECT' ? 'reject' : 'review'}">${p.status}</span></div>
        <div class="why">${(p.reasons || []).map(esc).join(' · ')}</div>
        <div class="why" style="font-size:11.5px">Clauses: ${(p.clause_refs || []).map(esc).join(', ') || '—'}</div>
        <div class="draft">“${esc(p.draft_message)}”</div>
        <details><summary class="summary">Tool calls (${p.tool_calls.length}) — grounded in the record</summary>
          ${p.tool_calls.map((t) => `<div>· ${esc(t.tool)}(${esc(JSON.stringify(t.args))})</div>`).join('')}</details>
        ${p.status === 'PENDING' ? `<div class="actions" style="margin-top:8px">
          <button class="primary" onclick="proposalDecision(${p.id},'APPLY_APPROVE')">Accept → approve</button>
          <button class="danger" onclick="proposalDecision(${p.id},'APPLY_REJECT')">Accept → reject</button>
          <button class="ghost" onclick="proposalDecision(${p.id},'DISMISS')">Dismiss</button></div>` : ''}
      </div>`).join('') : 'No proposals yet. The copilot investigates matters in review — every tool call is entered in the record.';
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
  if (status === 'REJECTED' && !note) return alert('A rejection needs a note for the record and the party.');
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
    render(`<div class="masthead"><h1>Outbox</h1><nav><a href="#" onclick="renderQueue();return false">← The Cause List</a></nav></div>
      <div class="empty">Could not load the outbox.<br>The desk could not reach the record — try again.</div>`);
    return;
  }
  render(`
  <div class="masthead">
    <h1>Outbox <em>— correspondence dispatched</em></h1>
    <nav><a href="#" onclick="renderQueue();return false">← The Cause List</a></nav>
  </div>
  <table class="board" style="margin-top:14px"><thead><tr><th>When</th><th>Matter</th><th>Template</th><th>To</th></tr></thead><tbody>
  ${notifications.map((n) => `<tr class="matter ${n.audience === 'ops_lead' ? 'hot' : ''}"><td class="mut" style="font-style:normal">${esc((n.created_at || '').slice(0, 16))}</td>
    <td class="no"><a href="#" onclick="openClaim('${n.claim_id}');return false">${esc(n.claim_id)}</a></td>
    <td><b>${esc(n.template)}</b></td><td>${esc(n.audience)}</td></tr>`).join('')}
  </tbody></table>
  <p class="outbox-note">Rejections are never dispatched automatically — an officer confirms first (playbook B4). Shaded rows went to the ops lead.</p>`);
}

officer ? renderQueue() : renderLogin();
