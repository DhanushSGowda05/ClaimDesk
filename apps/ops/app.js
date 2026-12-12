// ClaimDesk ops desk — queue + claim detail + guarded actions. Vanilla JS.
const app = document.getElementById('app');
let officer = localStorage.getItem('cd_officer') || null;
let filters = { status: '', sort: 'oldest_update', flag: '', q: '' };
let timer = null;
let currentClaim = null;

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function render(html) { app.innerHTML = html; }

// ---------- sign-in ----------
function renderLogin() {
  render(`<div class="login"><div class="box">
    <div class="logo">ClaimDesk · Ops</div>
    <h1>Who's on shift?</h1>
    <p class="muted">Your name goes on every action in the audit trail.</p>
    <input id="name" placeholder="e.g. Arjun" autofocus>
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

// ---------- queue ----------
async function renderQueue() {
  clearInterval(timer);
  let claims = [];
  try { claims = (await api.get('/api/claims')).claims; } catch {}
  // client-side flag filter: recompute nothing — flags live in decision cache; use last_decision
  const open = claims.filter((c) => !['SETTLED', 'REJECTED', 'AUTO_CLOSED', 'WITHDRAWN'].includes(c.status));
  if (filters.q) claims = claims.filter((c) => (c.claim_id + c.policy_no).toLowerCase().includes(filters.q.toLowerCase()));
  if (filters.status) claims = claims.filter((c) => c.status === filters.status);
  if (filters.flag) claims = claims.filter((c) => (c.last_decision?.reasons || []).join(' ').toUpperCase().includes(filters.flag) || (c.last_decision || {}).rule === filters.flag);
  const sorters = {
    oldest_update: (a, b) => done(a) - done(b) || (a.status_updated_at || '').localeCompare(b.status_updated_at || ''),
    newest: (a, b) => done(a) - done(b) || (b.created_at || '').localeCompare(a.created_at || ''),
    payout: (a, b) => done(a) - done(b) || (b.estimated_payable_inr || 0) - (a.estimated_payable_inr || 0),
    incident: (a, b) => (b.incident_date || '').localeCompare(a.incident_date || ''),
  };
  const done = (c) => ['SETTLED', 'REJECTED', 'AUTO_CLOSED', 'WITHDRAWN'].includes(c.status) ? 1 : 0;
  claims.sort(sorters[filters.sort] || sorters.oldest_update);

  const rows = claims.map((c) => {
    const s = STATUS[c.status] || { label: c.status, cls: '', icon: '' };
    const age = c.status_updated_at ? Math.floor((Date.now() - new Date(c.status_updated_at + '+05:30').getTime()) / 86400000) : 0;
    const slaRisk = ['MANUAL_REVIEW', 'SENIOR_REVIEW'].includes(c.status) && age >= 2 ? '⚠' : c.status === 'DOCS_PENDING' && age >= 14 ? '⚠' : '';
    return `<tr onclick="openClaim('${c.claim_id}')" class="${['SETTLED','REJECTED','AUTO_CLOSED','WITHDRAWN'].includes(c.status) ? 'done' : ''}">
      <td><b>${esc(c.claim_id)}</b></td>
      <td>${esc(c.policy_no)}</td>
      <td>${esc(c.claim_type)}</td>
      <td><span class="chip ${s.cls}">${s.icon} ${s.label}</span>${slaRisk}</td>
      <td class="r">${c.estimated_payable_inr ? fmt(c.estimated_payable_inr) : '—'}</td>
      <td class="r">${age}d</td>
      <td class="muted">${esc((c.status_updated_at || '').slice(5, 10))}</td>
    </tr>`;
  }).join('');

  render(`
  <header>
    <div class="logo">ClaimDesk · Ops</div>
    <nav><span class="muted">On shift: <b>${esc(officer)}</b></span>
    <a href="#" onclick="renderOutbox();return false">Outbox</a>
    <a href="#" onclick="localStorage.removeItem('cd_officer');officer=null;renderLogin();return false">Sign out</a></nav>
  </header>
  <div class="bar">
    <input id="q" placeholder="Search claim / policy…" value="${esc(filters.q)}" oninput="filters.q=this.value;refreshRows()">
    <select onchange="filters.status=this.value;refreshRows()">
      <option value="">All statuses</option>
      ${Object.keys(STATUS).map((s) => `<option ${filters.status === s ? 'selected' : ''}>${s}</option>`).join('')}
    </select>
    <select onchange="filters.sort=this.value;refreshRows()">
      <option value="oldest_update" ${filters.sort === 'oldest_update' ? 'selected' : ''}>Needs attention (oldest update)</option>
      <option value="newest" ${filters.sort === 'newest' ? 'selected' : ''}>Newest</option>
      <option value="payout" ${filters.sort === 'payout' ? 'selected' : ''}>Highest payout</option>
      <option value="incident" ${filters.sort === 'incident' ? 'selected' : ''}>Latest incident</option>
    </select>
    <span class="muted small">${open.length} open · ${claims.length} shown</span>
  </div>
  ${claims.length ? `<table><thead><tr><th>Claim</th><th>Policy</th><th>Type</th><th>Status</th><th class="r">Est. payout</th><th class="r">Age</th><th>Updated</th></tr></thead><tbody id="rows">${rows}</tbody></table>
  <div class="muted small">⚠ marks claims at/near SLA limits (48h review · 15d docs). Click any row.</div>` : `
  <div class="empty"><div class="big">🎉 All clear</div><p>${open.length === 0 ? 'Every claim is handled. Nice work.' : 'No claims match these filters.'}</p></div>`}
  `);
  timer = setInterval(async () => { try { await refreshRows(); } catch {} }, 4000);
}
async function refreshRows() {
  // re-fetch and re-render tbody only if we're still on the queue screen
  if (!document.getElementById('rows')) return;
  const claims = (await api.get('/api/claims')).claims;
  let list = claims;
  if (filters.q) list = list.filter((c) => (c.claim_id + c.policy_no).toLowerCase().includes(filters.q.toLowerCase()));
  if (filters.status) list = list.filter((c) => c.status === filters.status);
  const sorters = {
    oldest_update: (a, b) => done(a) - done(b) || (a.status_updated_at || '').localeCompare(b.status_updated_at || ''),
    newest: (a, b) => done(a) - done(b) || (b.created_at || '').localeCompare(a.created_at || ''),
    payout: (a, b) => done(a) - done(b) || (b.estimated_payable_inr || 0) - (a.estimated_payable_inr || 0),
    incident: (a, b) => (b.incident_date || '').localeCompare(a.incident_date || ''),
  };
  const done = (c) => ['SETTLED', 'REJECTED', 'AUTO_CLOSED', 'WITHDRAWN'].includes(c.status) ? 1 : 0;
  list.sort(sorters[filters.sort] || sorters.oldest_update);
  document.getElementById('rows').innerHTML = list.map((c) => {
    const s = STATUS[c.status] || { label: c.status, cls: '', icon: '' };
    const age = c.status_updated_at ? Math.floor((Date.now() - new Date(c.status_updated_at + '+05:30').getTime()) / 86400000) : 0;
    const slaRisk = ['MANUAL_REVIEW', 'SENIOR_REVIEW'].includes(c.status) && age >= 2 ? '⚠' : c.status === 'DOCS_PENDING' && age >= 14 ? '⚠' : '';
    return `<tr onclick="openClaim('${c.claim_id}')" class="${['SETTLED','REJECTED','AUTO_CLOSED','WITHDRAWN'].includes(c.status) ? 'done' : ''}">
      <td><b>${esc(c.claim_id)}</b></td><td>${esc(c.policy_no)}</td><td>${esc(c.claim_type)}</td>
      <td><span class="chip ${s.cls}">${s.icon} ${s.label}</span>${slaRisk}</td>
      <td class="r">${c.estimated_payable_inr ? fmt(c.estimated_payable_inr) : '—'}</td>
      <td class="r">${age}d</td><td class="muted">${esc((c.status_updated_at || '').slice(5, 10))}</td></tr>`;
  }).join('');
}

// ---------- claim detail ----------
async function openClaim(id) {
  clearInterval(timer);
  currentClaim = id;
  const d = await api.get(`/api/claims/${encodeURIComponent(id)}`);
  const c = d.claim, p = d.policy, g = d.garage;
  const s = STATUS[c.status] || { label: c.status, cls: '', icon: '' };
  const reqDocs = { accident: 'RC, Licence, Estimate, Photos', theft: 'RC, Licence, FIR, Keys', flood: 'RC, Photos, Estimate', glass: 'RC, Photos, Estimate' }[c.claim_type] || '';
  const actions = {
    REJECT_RECOMMENDED: `<button class="danger" onclick="act('${c.claim_id}','REJECTED')">Confirm rejection (needs note)</button>`,
    MANUAL_REVIEW: `<button class="primary" onclick="act('${c.claim_id}','APPROVED')">Approve ${fmt(c.estimated_payable_inr)}</button>
                    <button class="danger" onclick="act('${c.claim_id}','REJECTED')">Reject</button>
                    <button class="ghost" onclick="agentReview('${c.claim_id}')">🤖 Review with AI</button>`,
    SENIOR_REVIEW: `<button class="primary" onclick="act('${c.claim_id}','APPROVED')">Approve ${fmt(c.estimated_payable_inr)}</button>
                    <button class="danger" onclick="act('${c.claim_id}','REJECTED')">Reject</button>
                    <button class="ghost" onclick="agentReview('${c.claim_id}')">🤖 Review with AI</button>`,
    CUSTOMER_CONFIRMATION_PENDING: `<span class="muted small">Waiting on customer's choice (NCB advisory).</span>`,
    FAST_TRACK_APPROVED: `<button class="primary" onclick="act('${c.claim_id}','SETTLED')">Mark settled</button>`,
    APPROVED: `<button class="primary" onclick="act('${c.claim_id}','SETTLED')">Mark settled</button>`,
  }[c.status] || `<span class="muted small">No actions for this status.</span>`;

  const hist = (d.history || []).map((h) => `<tr><td class="muted">${esc((h.at || '').slice(0, 16))}</td>
    <td><span class="mini">${esc(h.actor)}</span></td><td>${esc(h.action)}</td>
    <td>${esc(h.from_status || '')}${h.to_status && h.to_status !== h.from_status ? ' → ' + esc(h.to_status) : ''}</td>
    <td class="muted small">${h.rule || ''} ${esc(safeNote(h.detail))}</td></tr>`).join('');

  render(`
  <header><a href="#" onclick="renderQueue();return false">← Queue</a><b>${esc(c.claim_id)}</b>
  <span class="chip ${s.cls}">${s.icon} ${s.label}</span></header>
  <div class="cols">
  <div class="col">
    <div class="panel"><h3>Policy & vehicle</h3>
      <table class="kv"><tr><td>Holder</td><td><b>${esc(p.holder_name)}</b></td></tr>
      <tr><td>Vehicle</td><td>${esc(p.make_model)} · ${esc(p.reg_no)}</td></tr>
      <tr><td>Policy</td><td>${esc(p.policy_no)} · ${esc(p.start_date)} → ${esc(p.end_date)} ${new Date(p.end_date) >= new Date(c.incident_date) && new Date(p.start_date) <= new Date(c.incident_date) ? '✅' : '❌ not active'}</td></tr>
      <tr><td>IDV</td><td>${fmt(p.idv_inr)}</td></tr>
      <tr><td>NCB</td><td>${p.ncb_percent}% (${fmt(d.decision?.ncb_at_stake_inr || 0)} at stake)</td></tr>
      <tr><td>Zero-dep</td><td>${p.zero_dep_addon ? 'yes' : 'no'}</td></tr></table></div>
    <div class="panel"><h3>Incident</h3>
      <p>${esc(c.description || '—')}</p>
      <div class="kv">Incident ${esc(c.incident_date)} · reported ${esc(c.reported_at)} · garage ${esc(g ? g.name : '?')} ${g?.network ? '<span class="ok">★ network</span>' : '<span class="warn">non-network</span>'}</div></div>
    <div class="panel"><h3>Documents <span class="muted small">(${reqDocs})</span></h3>
      ${(c.documents_submitted || []).map((x) => `<div class="ok">✓ ${DOC_NAMES[x] || esc(x)}</div>`).join('')}
      ${(d.missing_documents || []).map((x) => `<div class="warn">✗ missing: ${DOC_NAMES[x] || esc(x)}</div>`).join('') || '<span class="ok">All required documents present.</span>'}</div>
    <div class="panel"><h3>Estimate lines</h3>
      ${(c.estimate || []).map((l) => `<div class="kv">${esc(l.item)} <span class="muted small">(${esc(l.part_type)})</span><span class="r">${fmt(l.amount_inr)}</span></div>`).join('') || '<span class="muted">No estimate lines.</span>'}</div>
  </div>
  <div class="col">
    <div class="panel decision"><h3>The engine's decision</h3>
      <div class="explanation">${esc(d.decision?.explanation || c.last_decision?.explanation || 'Not evaluated yet')}</div>
      ${d.flags?.length ? d.flags.map((f) => `<span class="chip mini flag">${FLAG_LABEL[f] || f}</span>`).join(' ') : '<span class="muted small">no flags</span>'}
      <div class="kv r mt">Est. payout <b>${fmt(c.estimated_payable_inr)}</b> · customer pays <b>${fmt(c.customer_pays_inr)}</b></div>
    </div>
    <div class="panel"><h3>Actions</h3>
      ${actions}
      <label>Note (goes to audit trail; required for rejections)</label>
      <textarea id="note" rows="2" placeholder="Why this decision"></textarea>
    </div>
    <div class="panel" id="agentpanel"><h3>AI copilot</h3>
      <div id="proposals" class="muted small">Loading proposals…</div>
    </div>
    <div class="panel"><h3>Notifications sent</h3>
      ${(d.notifications || []).map((n) => `<div class="kv">${esc(n.created_at?.slice(0, 16))} · <b>${esc(n.template)}</b> <span class="muted">to ${esc(n.audience)}</span></div>`).join('') || '<span class="muted">None yet.</span>'}</div>
    <div class="panel"><h3>Audit trail</h3><table class="hist">${hist || '<tr><td class="muted">Empty.</td></tr>'}</table></div>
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
        <div><b>${esc(p.recommendation)}</b> <span class="chip mini ${p.recommendation === 'APPROVE' ? 'approved' : p.recommendation === 'REJECT' ? 'rejected' : 'review'}">${p.status}</span></div>
        <div class="muted small">${(p.reasons || []).map(esc).join(' · ')}</div>
        <div class="muted small">Clauses: ${(p.clause_refs || []).map(esc).join(', ') || '—'}</div>
        <div class="draft">"${esc(p.draft_message)}"</div>
        <details class="muted small"><summary>Tool calls (${p.tool_calls.length}) — grounded in</summary>
          ${p.tool_calls.map((t) => `<div>🔧 ${esc(t.tool)}(${esc(JSON.stringify(t.args))})</div>`).join('')}</details>
        ${p.status === 'PENDING' ? `<div class="row mt">
          <button class="primary" onclick="proposalDecision(${p.id},'APPLY_APPROVE')">Accept → approve</button>
          <button class="danger" onclick="proposalDecision(${p.id},'APPLY_REJECT')">Accept → reject</button>
          <button class="ghost" onclick="proposalDecision(${p.id},'DISMISS')">Dismiss</button></div>` : ''}
      </div>`).join('') : 'No proposals yet. The copilot investigates claims in review — every tool call is logged below in the audit trail.';
  } catch { el.textContent = 'No proposals yet.'; }
}
async function agentReview(id) {
  const el = document.getElementById('proposals');
  el.innerHTML = '<div class="muted small">🤖 Copilot is investigating with its tools…</div>';
  try {
    const r = await api.send('POST', `/api/claims/${id}/agent-review`, {});
    openClaim(id);
  } catch (e) { el.innerHTML = `<div class="warn">Copilot failed: ${esc(e.message || e.error)}</div>`; }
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
  if (status === 'REJECTED' && !note) return alert('A rejection needs a note for the audit trail and the customer message.');
  if (!confirm(`Move ${id} → ${status}?`)) return;
  try {
    await api.send('PATCH', `/api/claims/${id}/status`, { status, note, actor: officer });
    openClaim(id);
  } catch (e) { alert(e.message || e.error || 'Transition not allowed'); }
}

// ---------- outbox ----------
async function renderOutbox() {
  clearInterval(timer);
  const { notifications } = await api.get('/api/notifications');
  render(`
  <header><a href="#" onclick="renderQueue();return false">← Queue</a><b>Outbox</b>
  <span class="muted small">${notifications.length} most recent messages</span></header>
  <table><thead><tr><th>When</th><th>Claim</th><th>Template</th><th>To</th></tr></thead><tbody>
  ${notifications.map((n) => `<tr class="${n.audience === 'ops_lead' ? 'hot' : ''}"><td class="muted">${esc((n.created_at || '').slice(0, 16))}</td>
    <td><a href="#" onclick="openClaim('${n.claim_id}');return false">${esc(n.claim_id)}</a></td>
    <td><b>${esc(n.template)}</b></td><td>${esc(n.audience)}</td></tr>`).join('')}
  </tbody></table>
  <div class="muted small">Rejections are never sent automatically — a human confirms first (playbook B4). 🔥 rows go to the ops lead.</div>`);
}

officer ? renderQueue() : renderLogin();
