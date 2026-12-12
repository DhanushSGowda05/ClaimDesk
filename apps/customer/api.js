// Shared fetch client (duplicated in ops app by design — two separate apps)
const API = 'http://localhost:8000';
const api = {
  async get(path) {
    const r = await fetch(API + path);
    if (!r.ok) throw await r.json().catch(() => ({ error: 'NETWORK' }));
    return r.json();
  },
  async send(method, path, body) {
    const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    if (!r.ok) throw await r.json().catch(() => ({ error: 'NETWORK' }));
    return r.json();
  },
};
