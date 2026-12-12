// Level 3B: claims reviewer copilot — a simple, inspectable agent loop.
// The LLM requests tools by name; we execute read-only tools, log every call,
// and stop when it returns a recommendation. It never writes claim state.
// A human then approves/edits/rejects the proposal via the API.
const fs = require('fs');
const path = require('path');
const { TOOLS, runTool } = require('./tools');
const store = require('../services/store');

const BASE = 'https://lpu-hack.ackodev.com/openai';
const MODEL = process.env.CLAIMDESK_MODEL || 'vultr/glm-5.3-flash';

function getKey() {
  if (process.env.BIFROST_KEY) return process.env.BIFROST_KEY;
  try {
    const cfg = fs.readFileSync(path.join(process.env.HOME, '.config/opencode/opencode.jsonc'), 'utf8');
    const m = cfg.match(/"apiKey":\s*"(sk-bf-[^"]+)"/);
    if (m) return m[1];
  } catch {}
  throw new Error('LLM key not found (set BIFROST_KEY)');
}

const SYSTEM = `You are the claims reviewer copilot for SureDrive motor insurance.
You investigate ONE claim using ONLY the tools provided, then recommend a decision.

Available tools:
${Object.entries(TOOLS).map(([n, t]) => `- ${n}: ${t.desc}`).join('\n')}

Protocol (strict):
- To investigate, reply with exactly one line: TOOL_CALL: <tool_name> <json args or {}>
- Repeat until you have: policy status, documents, payout math, flags/reasons, history.
- When ready, reply with ONLY a JSON object, no other text:
  {"decision": "APPROVE" | "REJECT" | "ESCALATE",
   "reasons": ["short reasons"],
   "clause_refs": ["e.g. M-6 exclusions, M-7 active policy, R4 senior review"],
   "draft_message": "plain, kind message to the customer explaining the outcome"}
Rules of engagement:
- Ground every reason in tool results. If a tool result doesn't support something, don't say it.
- REJECT is a recommendation only — a human confirms. Escalate (ESCALATE) if information is insufficient or inconsistent.
- Money numbers must come from calculate_payout. Never invent amounts.
- The draft message must be plain language for a stressed customer, under 80 words.`;

async function llm(messages) {
  const r = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getKey()}` },
    body: JSON.stringify({ model: MODEL, messages, temperature: 0 }),
  });
  if (!r.ok) throw new Error(`LLM ${r.status}: ${await r.text()}`);
  const j = await r.json();
  return j.choices[0].message.content;
}

async function reviewClaim(claimId, now) {
  const claim = store.getClaim(claimId);
  if (!claim) throw new Error('claim not found');
  if (!['MANUAL_REVIEW', 'SENIOR_REVIEW'].includes(claim.status))
    throw new Error('agent reviews only MANUAL_REVIEW or SENIOR_REVIEW claims');

  const messages = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `Review claim ${claimId}. Investigate with your tools before recommending.` },
  ];
  const toolLog = [];
  for (let i = 0; i < 8; i++) {
    const reply = (await llm(messages)).trim();
    const m = reply.match(/^TOOL_CALL:\s*(\w+)\s*(\{.*\})?\s*$/m);
    if (m) {
      const name = m[1];
      const args = m[2] ? JSON.parse(m[2]) : {};
      const { result } = runTool(claimId, name, args, now);
      toolLog.push({ tool: name, args, result });
      messages.push({ role: 'assistant', content: reply });
      messages.push({ role: 'user', content: `TOOL_RESULT ${name}: ${JSON.stringify(result).slice(0, 3500)}` });
      continue;
    }
    // parse final JSON (tolerate stray text around it)
    const j = reply.match(/\{[\s\S]*\}/);
    if (!j) {
      messages.push({ role: 'assistant', content: reply });
      messages.push({ role: 'user', content: 'That was not a tool call or valid JSON. Respond with the final JSON recommendation now.' });
      continue;
    }
    let rec;
    try { rec = JSON.parse(j[0]); } catch {
      messages.push({ role: 'assistant', content: reply });
      messages.push({ role: 'user', content: 'Invalid JSON. Respond with the final JSON recommendation only.' });
      continue;
    }
    return { toolLog, recommendation: rec, raw: reply };
  }
  throw new Error('agent did not converge in 8 steps');
}

module.exports = { reviewClaim, getKey, MODEL };
