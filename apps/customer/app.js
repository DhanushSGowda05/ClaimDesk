// ClaimDesk customer app — vanilla JS SPA. Identify → Home → File wizard → Track.
const app = document.getElementById('app');
const live = document.getElementById('live');
const store = {
  get policy() { return JSON.parse(localStorage.getItem('cd_policy') || 'null'); },
  set policy(p) { p ? localStorage.setItem('cd_policy', JSON.stringify(p)) : localStorage.removeItem('cd_policy'); },
};

const CLAIM_TYPES = [
  { id: 'accident', icon: '💥', label: 'Accident', desc: 'A collision or impact' },
  { id: 'theft', icon: '🚨', label: 'Theft', desc: 'The car was stolen' },
  { id: 'flood', icon: '🌊', label: 'Flood', desc: 'Water damage' },
  { id: 'glass', icon: '🪟', label: 'Glass', desc: 'Windshield or glass' },
];
const TYPE_ICONS = { accident: '💥', theft: '🚨', flood: '🌊', glass: '🪟' };
const MARK_SVG = `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect width="24" height="24" rx="7" fill="#2563eb"/><path d="M7 12.5l3.2 3.2L17 8.5" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

let wizard = {}; // draft state
const identifyState = { pno: '', reg: '' };

function render(html) { app.innerHTML = html; }
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function safeParse(s) { try { return JSON.parse(s); } catch { return null; } }
// All product timestamps are IST-naive strings — never UTC from toISOString.
const istNow = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 19);
const istDate = () => istNow().slice(0, 10);
// "Today · 09:41" / "Yesterday · 14:02" / "11 Dec · 12:00" — IST dates read straight off the naive string.
function fmtWhen(iso) {
  if (!iso) return '—';
  const day = iso.slice(0, 10), time = iso.slice(11, 16) || '00:00';
  const today = istDate();
  const yesterday = new Date(Date.now() + 5.5 * 3600 * 1000 - 86400000).toISOString().slice(0, 10);
  if (day === today) return `Today · ${time}`;
  if (day === yesterday) return `Yesterday · ${time}`;
  const d = new Date(day + 'T00:00:00+05:30');
  return `${new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(d)} · ${time}`;
}

// ---------- Identify ----------
function renderIdentify(error) {
  render(`
  <div class="card id-card">
    <div class="brand">${MARK_SVG}<b>ClaimDesk</b></div>
    <h1>Let's get your claim moving.</h1>
    <p class="muted">Find your policy to start. No account needed.</p>
    ${error ? `<div class="error" role="alert">${esc(error)}</div>` : ''}
    <label for="pno">Policy Number</label>
    <input id="pno" placeholder="e.g. MP-1006…" autocapitalize="characters" autocomplete="off" spellcheck="false" required>
    <label for="reg">Vehicle Registration <span class="muted small">(optional — it just confirms it's you)</span></label>
    <input id="reg" placeholder="e.g. KA-03-LM-4321…" autocapitalize="characters" autocomplete="off" spellcheck="false">
    <button class="primary big" onclick="identify()" ${identifyBusy ? 'disabled aria-busy="true"' : ''}>${identifyBusy ? 'Looking up your policy…' : 'Find My Policy'}</button>
    <p class="muted small" style="margin-top:14px">Just had an accident? Start now and add papers later.</p>
    <div class="id-foot">
      <span>Most claims decided in 48h</span>
      <a href="tel:18001234567">1800-123-4567</a>
    </div>
  </div>`);
  document.getElementById('pno').value = identifyState.pno;
  document.getElementById('reg').value = identifyState.reg;
}
let identifyBusy = false;
async function identify() {
  if (identifyBusy) return;
  const pno = document.getElementById('pno').value.trim().toUpperCase();
  const reg = document.getElementById('reg').value.trim().toUpperCase();
  identifyState.pno = pno; identifyState.reg = reg;
  if (!pno) return renderIdentify('Please enter your policy number. It is in your policy SMS or email.');
  identifyBusy = true;
  renderIdentify();
  try {
    const { policy } = await api.get(`/api/policies?policy_no=${encodeURIComponent(pno)}${reg ? `&reg_no=${encodeURIComponent(reg)}` : ''}`);
    store.policy = policy;
    renderHome();
  } catch (e) { renderIdentify(e.message || 'We could not find that policy. Check your policy card or call us.'); }
  identifyBusy = false;
}

// ---------- Home ----------
let lastHomeSnapshot = '';
function snapshotHome(claims) { return claims.map((c) => `${c.claim_id}:${c.status}:${c.status_updated_at}`).join('|'); }
async function renderHome() {
  const p = store.policy;
  if (!p) return renderIdentify();
  let claims = [];
  try { claims = (await api.get(`/api/claims?policy_no=${p.policy_no}`)).claims; } catch {}
  lastHomeSnapshot = snapshotHome(claims);
  const expired = p.active ? '' : `
    <div class="banner warn">⚠ <span>Your policy ended on ${p.end_date}. Claims for incidents before that date can still be filed. To renew, call SureDrive: 1800-123-4567.</span></div>`;
  render(`
  <header class="appbar">
    <div class="brand">${MARK_SVG}<b>ClaimDesk</b></div>
    <a class="link" href="#" onclick="logout();return false">Switch policy</a>
  </header>
  <h1>Hi ${esc(p.holder)} <span aria-hidden="true">👋</span></h1>
  <div class="muted small">${esc(p.vehicle.make_model)} · <span translate="no">${esc(p.vehicle.reg_no)}</span></div>
  ${expired}
  <button class="primary big" style="margin-top:14px" onclick="startWizard()">+ File a New Claim</button>
  <h2>Your Claims</h2>
  ${claims.length ? claims.map(claimCard).join('') : '<div class="card muted center">No claims yet — hope it stays that way. <span aria-hidden="true">👍</span></div>'}`);
  pollHome();
}
let homeTimer = null;
function pollHome() {
  clearInterval(homeTimer);
  homeTimer = setInterval(async () => {
    const p = store.policy;
    if (!p) return;
    try {
      const claims = (await api.get(`/api/claims?policy_no=${p.policy_no}`)).claims;
      // re-render only when something actually changed — never clobber the UI mid-tap
      if (snapshotHome(claims) !== lastHomeSnapshot) renderHome();
    } catch { /* backend unreachable: keep showing what we have */ }
  }, 6000);
}
function claimCard(c) {
  const s = STATUS[c.status] || { icon: '📋', short: c.status, chip: 'closed' };
  const t = TYPE_ICONS[c.claim_type] || '🚗';
  return `<a class="claimcard" href="#" onclick="renderTrack('${c.claim_id}');return false" aria-label="Track claim ${esc(c.claim_id)} — ${esc(s.short)}">
    <div class="cc-top">
      <span class="cc-icon" aria-hidden="true">${t}</span>
      <span class="cc-id"><b translate="no">${esc(c.claim_id)}</b><span class="muted small">${esc(c.claim_type)}</span></span>
      <span class="chip mini ${s.chip}">${s.icon} ${esc(s.short)}</span>
    </div>
    ${c.estimated_payable_inr ? `<div class="cc-amt"><span class="muted small">Estimated payout</span><span class="amount">${fmt(c.estimated_payable_inr)}</span></div>` : ''}
    <div class="cc-foot"><span class="muted">Updated ${fmtWhen(c.status_updated_at)}</span><span class="cc-go">Track <span aria-hidden="true">→</span></span></div>
  </a>`;
}
function logout() { store.policy = null; clearInterval(homeTimer); renderIdentify(); }

// ---------- Wizard (the 5-step flow is fixed product truth) ----------
const STEP_LABELS = ['What Happened?', 'When & What', 'Where Repairs Will Happen?', 'Documents', 'Repair Estimate'];
function startWizard() {
  wizard = { step: 1, claim_type: null, incident_date: '', description: '', garage_id: null, documents_submitted: [], estimate: [] };
  renderWizard();
}
async function renderWizard() {
  const s = wizard.step;
  let body = '';
  if (s === 1) body = `<h3>What Happened?</h3>` + CLAIM_TYPES.map((t) =>
    `<button class="choice" onclick="pickType('${t.id}')"><span class="big" aria-hidden="true">${t.icon}</span><b>${t.label}</b><span class="muted small">${t.desc}</span></button>`).join('');
  if (s === 2) body = `<h3>When & What</h3>
    <label for="idate">When did it happen?</label><input type="date" id="idate" value="${wizard.incident_date}" max="${istDate()}" onchange="wizard.incident_date=this.value">
    <label for="desc">Tell us in your words</label>
    <textarea id="desc" rows="4" placeholder="e.g. Reversed into a pole; rear bumper cracked." oninput="wizard.description=this.value">${esc(wizard.description)}</textarea>`;
  if (s === 3) {
    let garages;
    try { garages = (await api.get('/api/garages')).garages; }
    catch { garages = null; }
    body = garages
      ? `<h3>Where Repairs Will Happen?</h3>` + garages.map((g) => `
        <button class="choice" onclick="pickGarage('${g.garage_id}')">
          <b>${esc(g.name)}</b><span class="muted small">${esc(g.city)}</span>
          ${g.network ? '<span class="badge net">★ Network — cashless, we pay the garage</span>' : '<span class="badge nonnet">Reimbursement — you pay, we reimburse</span>'}
        </button>`).join('')
      : `<h3>Where Repairs Will Happen?</h3><div class="error" role="alert">Could not load garages. Check your connection, then go back and return to this step.</div>`;
  }
  if (s === 4) {
    let docs = [];
    try {
      const req = await api.send('POST', '/api/preview', { ...wizard, policy_no: store.policy.policy_no });
      docs = req.missing_documents.concat(wizard.documents_submitted);
    } catch {
      body = `<h3>Documents</h3><div class="error" role="alert">Could not load the document checklist. Check your connection, then go back and return to this step.</div>`;
    }
    if (docs.length) body = `<h3>Documents</h3><p class="muted small">For a ${esc(wizard.claim_type)} claim you\u2019ll need:</p>` +
      docs.map((d) => `<label class="docrow"><input type="checkbox" ${wizard.documents_submitted.includes(d) ? 'checked' : ''} onchange="toggleDoc('${d}', this.checked)">
      <span class="docinfo"><b>${DOC_NAMES[d].name}</b><br><span class="muted small">${DOC_NAMES[d].hint}</span></span></label>`).join('');
  }
  if (s === 5) {
    let pre;
    try { pre = await api.send('POST', '/api/preview', { ...wizard, policy_no: store.policy.policy_no, reported_at: istNow() }); }
    catch {
      render(`
      <header class="appbar"><a class="link" href="#" onclick="renderHome();return false">← Home</a><span class="appbar-id">File a Claim</span><span></span></header>
      <div class="wiz">${wizBar(s)}</div>
      <div class="card"><h3>Repair Estimate</h3><div class="error" role="alert">Could not calculate your estimate. Check your connection and try again.</div></div>
      <div class="row between"><span></span><button class="primary" onclick="renderWizard()">Try Again</button></div>`);
      return;
    }
    wizard.preview = pre;
    const rows = wizard.estimate.map((l, i) => `<div class="lrow"><input placeholder="Part (e.g. Rear bumper)" aria-label="Part name for estimate line ${i + 1}" value="${esc(l.item)}" oninput="wizard.estimate[${i}].item=this.value">
      <select aria-label="Part type for estimate line ${i + 1}" onchange="wizard.estimate[${i}].part_type=this.value">${['metal', 'plastic', 'glass', 'paint', 'rubber', 'fibreglass', 'labour'].map((t) => `<option ${l.part_type === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <input type="number" placeholder="₹" aria-label="Amount in rupees for estimate line ${i + 1}" value="${l.amount_inr || ''}" oninput="wizard.estimate[${i}].amount_inr=+this.value"></div>`).join('');
    body = `<h3>Repair Estimate</h3><p class="muted small">Ask your garage for the line items, or add your best guess — the officer can adjust later.</p>
      ${rows}<button class="ghost" style="padding:8px 12px" onclick="wizard.estimate.push({item:'',part_type:'metal',amount_inr:0});renderWizard()">+ Add a line</button>
      <div class="card preview">
        <div class="payrow">We estimate you'll receive<span class="amount big">${fmt(pre.estimated_payable_inr)}</span></div>
        <div class="payrow">Your part of the bill<span class="amount">${fmt(pre.customer_pays_inr)}</span></div>
        ${pre.breakdown.filter((b) => b.dep_rate > 0).map((b) => `<div class="muted small">− ${esc(b.item)}: ${Math.round(b.dep_rate * 100)}% depreciation (−${fmt(b.amount_inr - b.payable_line)})</div>`).join('')}
        <div class="muted small">− Compulsory deductible ${fmt(1000)}</div>
        ${pre.ncb_at_stake_inr > 0 && pre.estimated_payable_inr < pre.ncb_at_stake_inr ? `<div class="banner warn" style="margin:10px 0 0">⚠ <span>This claim would pay ${fmt(pre.estimated_payable_inr)} but reset your no-claim bonus worth ${fmt(pre.ncb_at_stake_inr)}. You'll get to choose whether to claim.</span></div>` : ''}
        <div class="muted small why">Estimate only — final amount after our officer checks the repair.</div>
      </div>`;
  }
  render(`
  <header class="appbar"><a class="link" href="#" onclick="renderHome();return false">← Home</a><span class="appbar-id">File a Claim</span><span></span></header>
  <div class="wiz">${wizBar(s)}</div>
  <div class="card">${body}</div>
  ${wizard.error ? `<div class="error" role="alert">${esc(wizard.error)}</div>` : ''}
  <div class="row between">
    ${s > 1 ? '<button class="ghost" onclick="wizard.step--;renderWizard()">← Back</button>' : '<span></span>'}
    ${s < 5 ? '<button class="primary" onclick="nextStep()">Next →</button>' : `<button class="primary big" id="filebtn" ${filing ? 'disabled' : ''} onclick="fileClaim()">${filing ? 'Filing…' : 'File My Claim'}</button>`}
  </div>`);
}
function wizBar(s) {
  return `<div class="wizbar" role="progressbar" aria-valuemin="1" aria-valuemax="5" aria-valuenow="${s}" aria-label="Step ${s} of 5"><div class="wizfill" style="width:${s * 20}%"></div></div>
  <div class="wizlabel">Step ${s} of 5 · ${STEP_LABELS[s - 1]}</div>`;
}
function pickType(t) { wizard.claim_type = t; wizard.step = 2; renderWizard(); }
async function pickGarage(g) { wizard.garage_id = g; wizard.step = 4; renderWizard(); }
function toggleDoc(d, on) { if (on) wizard.documents_submitted.push(d); else wizard.documents_submitted = wizard.documents_submitted.filter((x) => x !== d); }
async function nextStep() {
  wizard.error = '';
  if (wizard.step === 2) {
    wizard.incident_date = document.getElementById('idate').value;
    wizard.description = document.getElementById('desc').value;
    if (!wizard.incident_date) { wizard.error = 'Pick the incident date so we know when it happened.'; renderWizard(); return; }
    if (!wizard.estimate.length) wizard.estimate = [{ item: '', part_type: 'metal', amount_inr: 0 }];
  }
  wizard.step++; renderWizard();
}
let filing = false;
async function fileClaim() {
  if (filing) return; // double-tap would file twice — the engine flags duplicates
  wizard.error = '';
  wizard.estimate = wizard.estimate.filter((l) => l.amount_inr > 0);
  filing = true;
  const btn = document.getElementById('filebtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Filing…'; }
  try {
    const res = await api.send('POST', '/api/claims', { ...wizard, policy_no: store.policy.policy_no, reported_at: istNow() });
    renderResult(res);
  } catch (e) { wizard.error = e.message || 'Could not file the claim. Check your connection and try again.'; renderWizard(); }
  filing = false;
}
function renderResult(res) {
  const s = STATUS[res.status] || { icon: '📋', human: res.status, next: '', chip: 'closed' };
  render(`
  <header class="appbar"><span></span><span class="appbar-id">Claim Filed</span><span></span></header>
  <div class="card center">
    <div class="result-check" aria-hidden="true">✓</div>
    <h1 style="margin-top:0">Claim <span translate="no">${esc(res.claim_id)}</span> Filed</h1>
    <div class="chip ${s.chip}">${s.icon} ${esc(s.human)}</div>
    ${res.estimated_payable_inr ? `<div style="margin-top:14px" class="payrow">Estimated payout<span class="amount big">${fmt(res.estimated_payable_inr)}</span></div>
    <div class="payrow muted">Your part of the bill<span class="amount">${fmt(res.customer_pays_inr || 0)}</span></div>` : ''}
    ${res.missing_documents?.length ? `<div class="banner" style="text-align:left">📄 <span>Still needed: ${res.missing_documents.map((d) => DOC_NAMES[d]?.name || d).join(', ')}. Add them any time — your claim is already moving.</span></div>` : ''}
    <p class="muted" style="margin-top:10px">${esc(s.next)}</p>
    <button class="primary big" onclick="renderTrack('${res.claim_id}')">Track My Claim</button>
  </div>`);
}

// ---------- Journey: where the claim is on its path ----------
const JOURNEY = {
  DOCS_PENDING: [['Filed', 'done'], ['Documents', 'active'], ['Review', 'todo'], ['Approved', 'todo'], ['Settled', 'todo']],
  MANUAL_REVIEW: [['Filed', 'done'], ['Documents', 'done'], ['Review', 'active'], ['Approved', 'todo'], ['Settled', 'todo']],
  SENIOR_REVIEW: [['Filed', 'done'], ['Documents', 'done'], ['Review', 'active'], ['Approved', 'todo'], ['Settled', 'todo']],
  CUSTOMER_CONFIRMATION_PENDING: [['Filed', 'done'], ['Documents', 'done'], ['Review', 'active'], ['Approved', 'todo'], ['Settled', 'todo']],
  REJECT_RECOMMENDED: [['Filed', 'done'], ['Documents', 'done'], ['Review', 'active'], ['Approved', 'todo'], ['Settled', 'todo']],
  FAST_TRACK_APPROVED: [['Filed', 'done'], ['Documents', 'done'], ['Review', 'done'], ['Approved', 'active'], ['Settled', 'todo']],
  APPROVED: [['Filed', 'done'], ['Documents', 'done'], ['Review', 'done'], ['Approved', 'active'], ['Settled', 'todo']],
  SETTLED: [['Filed', 'done'], ['Documents', 'done'], ['Review', 'done'], ['Approved', 'done'], ['Settled', 'done']],
  REJECTED: [['Filed', 'done'], ['Documents', 'done'], ['Review', 'done'], ['Closed', 'closed']],
  AUTO_CLOSED: [['Filed', 'done'], ['Documents', 'closed']],
  WITHDRAWN: [['Filed', 'done'], ['Documents', 'done'], ['Review', 'done'], ['Closed', 'closed']],
};
function journeyHTML(status) {
  const stages = JOURNEY[status];
  if (!stages) return '';
  return `<div class="journey" role="list" aria-label="Where your claim is on its journey">${stages.map(([label, state]) => {
    const node = state === 'done' ? '<span aria-hidden="true">✓</span>' : state === 'closed' ? '<span aria-hidden="true">✕</span>' : state === 'active' ? '<span class="jdot"></span>' : '';
    return `<div class="jstage ${state}" role="listitem"><div class="jnode">${node}</div><div class="jlabel">${label}</div></div>`;
  }).join('')}</div>`;
}

// ---------- Timeline: the claim's story, newest last ----------
const EVENTS = {
  TRIAGE: { icon: '📋', title: 'Claim filed & triaged' },
  DOCUMENTS_ADDED: { icon: '📎', title: 'Documents added' },
  STATUS_CHANGE: { icon: '🧭', title: (h) => (STATUS[h.to_status] ? `Moved to ${STATUS[h.to_status].short}` : 'Status updated') },
  NOTE: { icon: '📝', title: 'Note added' },
  NCB_DECISION: { icon: '🤝', title: 'Your choice recorded' },
  REMINDER_SENT: { icon: '⏰', title: 'Reminder sent' },
  SLA_BREACH: { icon: '⚠️', title: 'Time-limit alert raised' },
  AUTO_CLOSED: { icon: '🌙', title: 'Claim closed' },
  PROPOSAL_MADE: { icon: '🤖', title: 'AI copilot reviewed this claim' },
  PROPOSAL_APPLIED: { icon: '🤖', title: 'Copilot proposal applied' },
  PROPOSAL_DISMISSED: { icon: '🤖', title: 'Copilot proposal dismissed' },
};
function eventDetail(h) {
  const d = safeParse(h.detail);
  switch (h.action) {
    case 'TRIAGE': return d?.explanation;
    case 'DOCUMENTS_ADDED': return (d?.added || []).map((x) => DOC_NAMES[x]?.name || x).join(', ');
    case 'STATUS_CHANGE': return d?.note || (h.rule ? `Engine rule ${h.rule}` : '');
    case 'NOTE': return d?.note;
    case 'NCB_DECISION': return d?.proceed ? 'Claimed — payout over the no-claim bonus' : 'Withdrew — kept the no-claim bonus';
    case 'AUTO_CLOSED': return 'No documents were received in time';
    case 'SLA_BREACH': return 'A time limit was crossed; the team has been alerted';
    case 'REMINDER_SENT': return 'A gentle nudge about pending documents';
    case 'PROPOSAL_MADE': return d?.decision ? `Recommended: ${d.decision}` : '';
    default: return '';
  }
}
// Convert one audit row into a displayable timeline event.
function toEvent(h) {
  const ev = EVENTS[h.action] || { icon: '•', title: h.action.replace(/_/g, ' ').toLowerCase() };
  return { icon: ev.icon, title: typeof ev.title === 'function' ? ev.title(h) : ev.title, sub: eventDetail(h), at: h.at };
}
const parseIST = (s) => (s ? new Date(s + '+05:30').getTime() : 0);

function timelineHTML(history, claim) {
  const real = (history || []).filter((h) => !h.action.startsWith('TOOL_CALL:'));
  const actions = new Set(real.map((h) => h.action));
  let events = real.map(toEvent);
  // Fill in the context anchors the log doesn't record, so every claim reads as a
  // complete story: that it was filed, which documents are on file, and when it
  // last moved stage.
  if (!actions.has('TRIAGE')) events.push({ icon: '📋', title: 'Claim filed & triaged', sub: claim.last_decision?.explanation || '', at: claim.created_at });
  if ((claim.documents_submitted || []).length && !actions.has('DOCUMENTS_ADDED')) {
    events.push({ icon: '📎', title: 'Documents received', sub: claim.documents_submitted.map((x) => DOC_NAMES[x]?.name || x).join(', '), at: claim.created_at });
  }
  if (claim.status && !actions.has('STATUS_CHANGE') && parseIST(claim.status_updated_at) - parseIST(claim.created_at) > 60000) {
    events.push({ icon: '🧭', title: `Moved to ${STATUS[claim.status]?.short || claim.status}`, sub: '', at: claim.status_updated_at });
  }
  events.sort((a, b) => (a.at < b.at ? -1 : 1));
  if (!events.length) return `<div class="tl-empty">
    <div class="tl-node" aria-hidden="true">🕐</div>
    <div><b>Nothing yet</b><div class="muted small">Your claim was just filed — every update will appear here as it happens.</div></div>
  </div>`;
  return events.map((e, i) => `
    <div class="tl-item${i === events.length - 1 ? ' latest' : ''}">
      <div class="tl-node" aria-hidden="true">${e.icon}</div>
      <div class="tl-body">
        <div class="tl-title">${esc(e.title)}</div>
        ${e.sub ? `<div class="tl-sub">${esc(e.sub)}</div>` : ''}
        <div class="tl-when">${fmtWhen(e.at)}</div>
      </div>
    </div>`).join('');
}

// ---------- Track ----------
let trackTimer = null;
let lastTrackSnapshot = '';
let trackError = '';
function snapshotTrack(data) {
  const c = data.claim;
  return `${c.status}:${c.status_updated_at}:${(c.documents_submitted || []).length}:${(data.history || []).length}:${c.estimated_payable_inr || 0}`;
}
async function renderTrack(id) {
  clearInterval(homeTimer); clearInterval(trackTimer);
  let data;
  try { data = await api.get(`/api/claims/${encodeURIComponent(id)}`); }
  catch { render('<div class="card center">Could not load this claim.<br><button class="ghost" onclick="renderHome()">← Home</button></div>'); return; }
  const c = data.claim, s = STATUS[c.status] || { icon: '📋', human: c.status, next: '', chip: 'closed' };
  const missing = data.missing_documents || [];
  const needs = missing.length ? `
    <div class="card">
      <h3>What We Need From You</h3>
      <p class="muted small" style="margin:-4px 0 6px">Add these and your claim moves the same day.</p>
      ${missing.map((d) => `<div class="docrow row between">
        <div class="docinfo"><b>${esc(DOC_NAMES[d]?.name || d)}</b><div class="muted small">${esc(DOC_NAMES[d]?.hint || '')}</div></div>
        <button class="primary small" onclick="addDoc('${c.claim_id}','${d}')">Add</button>
      </div>`).join('')}
    </div>` : '<div class="banner ok">✓ <span>You\u2019re all set — nothing needed from you right now.</span></div>';
  const money = c.estimated_payable_inr ? `
    <div class="card">
      <h3>Money</h3>
      <div class="money-hero"><div class="muted small">Estimated payout</div><span class="amount huge">${fmt(c.estimated_payable_inr)}</span></div>
      <div class="payrow sub"><span>Your part of the bill</span><span class="amount">${fmt(c.customer_pays_inr || 0)}</span></div>
      ${data.decision?.explanation ? `<p class="muted small why">${esc(data.decision.explanation)}</p>` : ''}
    </div>` : '';
  const ncb = c.status === 'CUSTOMER_CONFIRMATION_PENDING' ? `
    <div class="card preview">
      <h3>Your Call</h3>
      <div class="payrow"><span>This claim pays</span><span class="amount big">${fmt(c.estimated_payable_inr)}</span></div>
      <div class="payrow"><span>No-claim bonus you\u2019d lose</span><span class="amount">${fmt(c.ncb_at_stake_inr)}</span></div>
      <p class="muted small" style="margin-top:6px">Choosing to claim resets the bonus — your next renewal premium may be higher.</p>
      <div class="row stack" style="margin-top:10px">
        <button class="primary" style="margin-top:0" onclick="ncbDecision('${c.claim_id}', true)">Claim Anyway</button>
        <button class="ghost" onclick="ncbDecision('${c.claim_id}', false)">Withdraw — Keep My NCB</button>
      </div>
    </div>` : '';
  render(`
  <header class="appbar"><a class="link" href="#" onclick="renderHome();return false">← Home</a><b class="appbar-id" translate="no">${esc(c.claim_id)}</b><span></span></header>
  <div class="hero ${s.chip}">
    <div class="hero-icon" aria-hidden="true">${s.icon}</div>
    <div class="hero-copy">
      <div class="hero-status">${esc(s.human)}</div>
      <p class="hero-next">${esc(s.next)}</p>
      <div class="hero-updated">Updated ${fmtWhen(c.status_updated_at)}</div>
    </div>
  </div>
  ${trackError ? `<div class="error" role="alert">${esc(trackError)}</div>` : ''}
  <div class="card">
    <h3>Your Claim's Journey</h3>
    ${journeyHTML(c.status)}
  </div>
  ${needs}
  ${ncb}
  ${money}
  <div class="card">
    <h3>History</h3>
    <div class="tl">${timelineHTML(data.history, c)}</div>
  </div>`);
  lastTrackSnapshot = snapshotTrack(data);
  trackTimer = setInterval(async () => {
    try {
      const fresh = await api.get(`/api/claims/${id}`);
      // re-render only when the claim actually moved — no clobbering, no flicker
      if (snapshotTrack(fresh) !== lastTrackSnapshot) {
        const st = STATUS[fresh.claim.status];
        if (st && live) live.textContent = st.human;
        renderTrack(id);
      }
    } catch { /* keep showing what we have */ }
  }, 6000);
}
async function addDoc(id, doc) {
  trackError = '';
  try {
    await api.send('POST', `/api/claims/${id}/documents`, { documents: [doc] });
    renderTrack(id);
  } catch (e) { trackError = e.message || 'Could not add that document. Check your connection and try again.'; renderTrack(id); }
}
async function ncbDecision(id, proceed) {
  trackError = '';
  try {
    await api.send('POST', `/api/claims/${id}/customer-decision`, { proceed });
    renderTrack(id);
  } catch (e) { trackError = e.message || 'Could not record your choice. Check your connection and try again.'; renderTrack(id); }
}

// ---------- boot ----------
if (store.policy) renderHome(); else renderIdentify();
