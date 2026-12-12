// ClaimDesk customer app — vanilla JS SPA. Identify → Home → File wizard → Track.
const app = document.getElementById('app');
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

let wizard = {}; // draft state

function render(html) { app.innerHTML = html; }
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ---------- Identify ----------
function renderIdentify(error) {
  render(`
  <div class="card center">
    <div class="logo">ClaimDesk</div>
    <h1>Let's get your claim moving.</h1>
    <p class="muted">Find your policy to start. No account needed.</p>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <label>Policy number</label>
    <input id="pno" placeholder="MP-1006" autocapitalize="characters">
    <label>Vehicle registration</label>
    <input id="reg" placeholder="KA-03-LM-4321" autocapitalize="characters">
    <button class="primary" onclick="identify()">Find my policy</button>
    <p class="muted small">Just had an accident? You can start now and add papers later.</p>
    <p class="muted small">Trouble finding it? Call us: 1800-123-4567</p>
  </div>`);
}
async function identify() {
  const pno = document.getElementById('pno').value.trim().toUpperCase();
  const reg = document.getElementById('reg').value.trim().toUpperCase();
  if (!pno || !reg) return renderIdentify('Please fill in both fields.');
  try {
    const { policy } = await api.get(`/api/policies?policy_no=${encodeURIComponent(pno)}&reg_no=${encodeURIComponent(reg)}`);
    store.policy = policy;
    renderHome();
  } catch (e) { renderIdentify(e.message || 'We could not find that policy. Check your policy card or call us.'); }
}

// ---------- Home ----------
async function renderHome() {
  const p = store.policy;
  if (!p) return renderIdentify();
  let claims = [];
  try { claims = (await api.get(`/api/claims?policy_no=${p.policy_no}`)).claims; } catch {}
  const expired = p.active ? '' : `
    <div class="banner warn">⚠ Your policy ended on ${p.end_date}. Claims for incidents before that date can still be filed.
    To renew, call SureDrive: 1800-123-4567.</div>`;
  render(`
  <header><div><b>Hi ${esc(p.holder)} 👋</b><div class="muted small">${esc(p.vehicle.make_model)} · ${esc(p.vehicle.reg_no)} · ${esc(p.policy_no)}</div></div>
  <a href="#" class="muted small" onclick="logout();return false">Not you?</a></header>
  ${expired}
  <button class="primary big" onclick="startWizard()">+ File a new claim</button>
  <h2>Your claims</h2>
  ${claims.length ? claims.map(claimCard).join('') : '<div class="card muted center">No claims — hope it stays that way. 👍</div>'}`);
  pollHome();
}
let homeTimer = null;
function pollHome() { clearInterval(homeTimer); homeTimer = setInterval(async () => { if (location.hash === '' || location.hash === '#home') { try { await renderHomeOnce(); } catch {} } }, 6000); }
async function renderHomeOnce() { /* lightweight refresh */ const p = store.policy; const claims = (await api.get(`/api/claims?policy_no=${p.policy_no}`)).claims; }
function claimCard(c) {
  const s = STATUS[c.status] || { icon: '📋', human: c.status, next: '' };
  return `<a class="card claimcard" href="#" onclick="renderTrack('${c.claim_id}');return false">
    <div class="row"><b>${esc(c.claim_id)}</b><span class="muted small">${esc(c.claim_type)}</span></div>
    <div>${s.icon} ${esc(s.human)}</div>
    ${c.estimated_payable_inr ? `<div class="amount">${fmt(c.estimated_payable_inr)}</div>` : ''}
    <div class="muted small">Updated ${esc((c.status_updated_at || '').slice(0, 10))} · tap to track →</div>
  </a>`;
}
function logout() { store.policy = null; clearInterval(homeTimer); renderIdentify(); }

// ---------- Wizard ----------
function startWizard() {
  wizard = { step: 1, claim_type: null, incident_date: '', description: '', garage_id: null, documents_submitted: [], estimate: [] };
  renderWizard();
}
async function renderWizard() {
  const s = wizard.step;
  const dots = [1, 2, 3, 4, 5].map((i) => `<span class="dot ${i <= s ? 'on' : ''}">${i}</span>`).join('');
  let body = '';
  if (s === 1) body = `<h2>What happened?</h2>` + CLAIM_TYPES.map((t) =>
    `<button class="choice" onclick="pickType('${t.id}')"><span class="big">${t.icon}</span><b>${t.label}</b><span class="muted small">${t.desc}</span></button>`).join('');
  if (s === 2) body = `<h2>When + what</h2>
    <label>When did it happen?</label><input type="date" id="idate" value="${wizard.incident_date}" max="${new Date().toISOString().slice(0, 10)}" onchange="wizard.incident_date=this.value">
    <label>Tell us in your words</label>
    <textarea id="desc" rows="4" placeholder="e.g. Reversed into a pole; rear bumper cracked." oninput="wizard.description=this.value">${esc(wizard.description)}</textarea>`;
  if (s === 3) {
    const garages = (await api.get('/api/garages')).garages;
    body = `<h2>Where will repairs happen?</h2>` + garages.map((g) => `
      <button class="choice" onclick="pickGarage('${g.garage_id}')">
        <b>${esc(g.name)}</b><span class="muted small">${esc(g.city)}</span>
        ${g.network ? '<span class="badge net">★ Network — cashless, we pay the garage</span>' : '<span class="badge nonnet">Reimbursement — you pay, we reimburse</span>'}
      </button>`).join('');
  }
  if (s === 4) {
    const req = await api.send('POST', '/api/preview', { ...wizard, policy_no: store.policy.policy_no });
    const docs = req.missing_documents.concat(wizard.documents_submitted);
    body = `<h2>Documents</h2><p class="muted">For a ${esc(wizard.claim_type)} claim you'll need:</p>` +
      docs.map((d) => `<label class="docrow"><input type="checkbox" ${wizard.documents_submitted.includes(d) ? 'checked' : ''} onchange="toggleDoc('${d}', this.checked)">
      <span><b>${DOC_NAMES[d].name}</b><br><span class="muted small">${DOC_NAMES[d].hint}</span></span></label>`).join('');
  }
  if (s === 5) {
    const pre = await api.send('POST', '/api/preview', { ...wizard, policy_no: store.policy.policy_no, reported_at: new Date().toISOString().slice(0, 19) });
    wizard.preview = pre;
    const rows = wizard.estimate.map((l, i) => `<div class="lrow"><input placeholder="Part (e.g. Rear bumper)" value="${esc(l.item)}" oninput="wizard.estimate[${i}].item=this.value">
      <select onchange="wizard.estimate[${i}].part_type=this.value">${['metal', 'plastic', 'glass', 'paint', 'rubber', 'fibreglass', 'labour'].map((t) => `<option ${l.part_type === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <input type="number" placeholder="₹" value="${l.amount_inr || ''}" oninput="wizard.estimate[${i}].amount_inr=+this.value"></div>`).join('');
    body = `<h2>Repair estimate</h2><p class="muted small">Ask your garage for the line items, or add your best guess — the officer can adjust later.</p>
      ${rows}<button class="ghost" onclick="wizard.estimate.push({item:'',part_type:'metal',amount_inr:0});renderWizard()">+ Add a line</button>
      <div class="card preview">
        <div class="payrow">We estimate you'll receive<div class="amount big">${fmt(pre.estimated_payable_inr)}</div></div>
        <div class="payrow">Your part of the bill<div class="amount">${fmt(pre.customer_pays_inr)}</div></div>
        ${pre.breakdown.filter((b) => b.dep_rate > 0).map((b) => `<div class="muted small">− ${esc(b.item)}: ${Math.round(b.dep_rate * 100)}% depreciation (−${fmt(b.amount_inr - b.payable_line)})</div>`).join('')}
        <div class="muted small">− Compulsory deductible ${fmt(1000)}</div>
        ${pre.ncb_at_stake_inr > 0 && pre.estimated_payable_inr < pre.ncb_at_stake_inr ? `<div class="banner warn">⚠ This claim would pay ${fmt(pre.estimated_payable_inr)} but reset your no-claim bonus worth ${fmt(pre.ncb_at_stake_inr)}. You'll get to choose whether to claim.</div>` : ''}
        <div class="muted small">Estimate only — final amount after our officer checks the repair.</div>
      </div>`;
  }
  render(`
  <header><a href="#" onclick="renderHome();return false">← Home</a><span class="dots">${dots}</span></header>
  <div class="card">${body}</div>
  <div class="row between">
    ${s > 1 ? '<button class="ghost" onclick="wizard.step--;renderWizard()">← Back</button>' : '<span></span>'}
    ${s < 5 ? '<button class="primary" onclick="nextStep()">Next →</button>' : '<button class="primary big" onclick="fileClaim()">File my claim</button>'}
  </div>`);
}
function pickType(t) { wizard.claim_type = t; wizard.step = 2; renderWizard(); }
async function pickGarage(g) { wizard.garage_id = g; wizard.step = 4; renderWizard(); }
function toggleDoc(d, on) { if (on) wizard.documents_submitted.push(d); else wizard.documents_submitted = wizard.documents_submitted.filter((x) => x !== d); }
async function nextStep() {
  if (wizard.step === 2) {
    wizard.incident_date = document.getElementById('idate').value;
    wizard.description = document.getElementById('desc').value;
    if (!wizard.incident_date) return alert('Please pick the incident date.');
    if (wizard.step === 2 && !wizard.estimate.length) wizard.estimate = [{ item: '', part_type: 'metal', amount_inr: 0 }];
  }
  wizard.step++; renderWizard();
}
async function fileClaim() {
  wizard.estimate = wizard.estimate.filter((l) => l.amount_inr > 0);
  try {
    const res = await api.send('POST', '/api/claims', { ...wizard, policy_no: store.policy.policy_no, reported_at: new Date().toISOString().slice(0, 19) });
    renderResult(res);
  } catch (e) { alert(e.message || 'Could not file the claim. Please try again.'); }
}
function renderResult(res) {
  const s = STATUS[res.status] || { icon: '📋', human: res.status, next: '' };
  render(`<div class="card center">
    <div class="big">✅</div>
    <h1>Claim ${esc(res.claim_id)} filed</h1>
    <div class="chip ${s.chip}">${s.icon} ${esc(s.human)}</div>
    ${res.estimated_payable_inr ? `<div class="payrow">Estimated payout<div class="amount big">${fmt(res.estimated_payable_inr)}</div></div>
    <div class="payrow muted">Your part of the bill<div class="amount">${fmt(res.customer_pays_inr || 0)}</div></div>` : ''}
    ${res.missing_documents?.length ? `<div class="banner">📄 Still needed: ${res.missing_documents.map((d) => DOC_NAMES[d]?.name || d).join(', ')}. Add them any time — your claim is already moving.</div>` : ''}
    <p class="muted">${esc(s.next)}</p>
    <button class="primary big" onclick="renderTrack('${res.claim_id}')">Track my claim</button>
  </div>`);
}

// ---------- Track ----------
let trackTimer = null;
async function renderTrack(id) {
  clearInterval(homeTimer); clearInterval(trackTimer);
  let data;
  try { data = await api.get(`/api/claims/${encodeURIComponent(id)}`); }
  catch { render('<div class="card center">Could not load this claim.<br><button class="ghost" onclick="renderHome()">← Home</button></div>'); return; }
  const c = data.claim, s = STATUS[c.status] || { icon: '📋', human: c.status, next: '' };
  const missing = data.missing_documents || [];
  const timeline = (data.history || []).map((h) => `<div class="titem"><div class="tdot"></div><div>
    <b>${esc(h.action.replace(/_/g, ' ').toLowerCase())}</b> ${h.rule ? `<span class="chip mini">${esc(h.rule)}</span>` : ''}
    <div class="muted small">${h.detail && safeDetail(h.detail)} · ${esc((h.at || '').slice(0, 16))}</div></div></div>`).join('');
  render(`
  <header><a href="#" onclick="renderHome();return false">← Home</a><b>${esc(c.claim_id)}</b></header>
  <div class="card">
    <div class="chip ${s.chip}">${s.icon} ${esc(s.human)}</div>
    <div class="muted small">Updated ${esc((c.status_updated_at || '').slice(0, 16))}</div>
    <h3>What happens next</h3><p>${esc(s.next)}</p>
    ${missing.length ? `<h3>What we need from you</h3>
      ${missing.map((d) => `<div class="docrow row between"><div><b>${DOC_NAMES[d]?.name || d}</b><div class="muted small">${DOC_NAMES[d]?.hint || ''}</div></div>
      <button class="primary small" onclick="addDoc('${c.claim_id}','${d}')">Add</button></div>`).join('')}` : '<div class="banner ok">You\u2019re all set — nothing needed from you right now.</div>'}
    ${c.status === 'CUSTOMER_CONFIRMATION_PENDING' ? `<div class="card preview">
      <h3>Your call</h3>
      <div class="payrow">This claim pays<div class="amount big">${fmt(c.estimated_payable_inr)}</div></div>
      <div class="payrow">No-claim bonus you'd lose<div class="amount">${fmt(c.ncb_at_stake_inr)}</div></div>
      <div class="row"><button class="primary" onclick="ncbDecision('${c.claim_id}', true)">Claim anyway</button>
      <button class="ghost" onclick="ncbDecision('${c.claim_id}', false)">Withdraw — keep my NCB</button></div></div>` : ''}
    ${c.estimated_payable_inr ? `<h3>Money</h3>
      <div class="payrow">Estimated payout<div class="amount big">${fmt(c.estimated_payable_inr)}</div></div>
      <div class="payrow">Your part of the bill<div class="amount">${fmt(c.customer_pays_inr)}</div></div>` : ''}
    ${data.decision?.explanation ? `<div class="muted small">Why: ${esc(data.decision.explanation)}</div>` : ''}
    <h3>History</h3><div class="timeline">${timeline || '<span class="muted small">Just filed.</span>'}</div>
  </div>`);
  trackTimer = setInterval(async () => { try { renderTrackSilent(id); } catch {} }, 6000);
}
function safeDetail(d) { try { const j = JSON.parse(d); return esc(j.explanation || j.note || j.reasons?.join(', ') || j.added?.join(', ') || j.proceed != null ? '' : '') || '—'; } catch { return '—'; } }
async function renderTrackSilent(id) { /* re-render if status changed */ const data = await api.get(`/api/claims/${id}`); }
async function addDoc(id, doc) {
  await api.send('POST', `/api/claims/${id}/documents`, { documents: [doc] });
  renderTrack(id);
}
async function ncbDecision(id, proceed) {
  await api.send('POST', `/api/claims/${id}/customer-decision`, { proceed });
  renderTrack(id);
}

// ---------- boot ----------
if (store.policy) renderHome(); else renderIdentify();
