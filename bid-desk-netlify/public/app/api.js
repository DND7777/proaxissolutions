// Data access for the Bid Desk app.
// Phase A: company details, document records and bids stay in this browser (localStorage);
// tenders come from the site's own /api/tenders function.
// Phase B swaps localUserStore() for an account-backed store with the same methods.
import { GROUP_IDS } from './shared.js';
import { docTypes, COMPANY_FIELDS } from './constants.js';

const KEY = 'biddesk.v2';
const OLD_KEYS = ['biddesk.demo.v1'];
const STATUSES = ['preparing', 'submitted', 'won', 'lost'];
const MAX_IMPORT_BYTES = 2e6;

export class ApiError extends Error {
  constructor(message, status = 0, code = '') { super(message); this.status = status; this.code = code; }
}

const blank = () => ({
  version: 2,
  company: Object.fromEntries([...COMPANY_FIELDS.map((k) => [k, '']), ['groups', []]]),
  docs: {},
  bids: {},
});

const str = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const isYmd = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isIso = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));

// Rebuild a stored or imported state field by field, so a damaged or hand-edited file can never
// put unexpected types into the app.
function normalise(o, strict) {
  if (!o || typeof o !== 'object' || o.version !== 2) {
    if (strict) throw new ApiError('This file is not a Bid Desk export.', 400, 'bad_file');
    return blank();
  }
  const s = blank();
  const c = o.company && typeof o.company === 'object' ? o.company : {};
  for (const k of COMPANY_FIELDS) s.company[k] = str(c[k], k === 'address' ? 300 : 160);
  s.company.groups = Array.isArray(c.groups) ? [...new Set(c.groups.filter((g) => GROUP_IDS.includes(g)))] : [];

  const docs = o.docs && typeof o.docs === 'object' ? o.docs : {};
  for (const t of docTypes) {
    const d = docs[t.id];
    if (!d || typeof d !== 'object') continue;
    s.docs[t.id] = {
      file: str(d.file, 200) || 'document',
      size: Number.isFinite(d.size) && d.size >= 0 ? d.size : 0,
      uploaded: isIso(d.uploaded) ? d.uploaded : new Date().toISOString(),
      expires: isYmd(d.expires) ? d.expires : '',
    };
  }

  const bids = o.bids && typeof o.bids === 'object' ? o.bids : {};
  for (const [id, b] of Object.entries(bids)) {
    if (!/^[A-Za-z0-9-]{1,80}$/.test(id) || !b || typeof b !== 'object' || !b.tender || typeof b.tender !== 'object') continue;
    const t = b.tender;
    if (!isIso(t.closes)) continue;
    s.bids[id] = {
      created: isIso(b.created) ? b.created : new Date().toISOString(),
      status: STATUSES.includes(b.status) ? b.status : 'preparing',
      ...(isIso(b.submitted) ? { submitted: b.submitted } : {}),
      tender: {
        id, number: str(t.number, 120), title: str(t.title, 200), buyer: str(t.buyer, 160),
        province: str(t.province, 40), category: str(t.category, 120), closes: t.closes,
      },
      forms: b.forms && typeof b.forms === 'object' && !Array.isArray(b.forms) ? JSON.parse(JSON.stringify(b.forms)) : {},
    };
  }
  return s;
}

function localUserStore() {
  let ok = true;
  let state;
  try {
    OLD_KEYS.forEach((k) => localStorage.removeItem(k));
    const raw = localStorage.getItem(KEY);
    state = raw ? normalise(JSON.parse(raw), false) : blank();
  } catch {
    ok = false;
    state = blank();
  }
  const write = () => {
    if (!ok) return;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { ok = false; }
  };
  const copy = (v) => structuredClone(v);

  return {
    get blocked() { return !ok; },
    async loadAll() { return copy(state); },
    async saveCompany(company) { state.company = normalise({ ...state, company }, false).company; write(); },
    async saveDocument(type, meta) {
      if (meta) state.docs[type] = copy(meta); else delete state.docs[type];
      state = normalise(state, false); write();
    },
    async saveBid(id, bid) {
      if (bid) state.bids[id] = copy(bid); else delete state.bids[id];
      state = normalise(state, false); write();
    },
    async exportAll() { return { app: 'Bid Desk', exported: new Date().toISOString(), ...copy(state) }; },
    async importAll(text) {
      if (typeof text !== 'string' || text.length > MAX_IMPORT_BYTES) throw new ApiError('That file is too large to be a Bid Desk export.', 400, 'bad_file');
      let parsed;
      try { parsed = JSON.parse(text); } catch { throw new ApiError('That file could not be read. Choose the .json file Bid Desk downloaded.', 400, 'bad_file'); }
      state = normalise(parsed, true); write();
      return copy(state);
    },
    async clearAll() {
      state = blank();
      try { localStorage.removeItem(KEY); } catch { /* storage blocked: memory is cleared anyway */ }
      return copy(state);
    },
  };
}

async function getJson(url) {
  let res;
  try {
    res = await fetch(url, { headers: { accept: 'application/json' } });
  } catch {
    throw new ApiError('No connection. Check your internet and try again.', 0, 'offline');
  }
  let body = null;
  try { body = await res.json(); } catch { /* non-JSON error page */ }
  if (!res.ok) throw new ApiError((body && body.error) || `Something went wrong (error ${res.status}). Try again.`, res.status, (body && body.code) || '');
  return body;
}

const user = localUserStore();

export const api = {
  get storageBlocked() { return user.blocked; },
  loadAll: user.loadAll,
  saveCompany: user.saveCompany,
  saveDocument: user.saveDocument,
  saveBid: user.saveBid,
  exportAll: user.exportAll,
  importAll: user.importAll,
  clearAll: user.clearAll,
  listTenders(params) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== '' && v != null && !(Array.isArray(v) && !v.length)) p.set(k, Array.isArray(v) ? v.join(',') : String(v));
    return getJson('/api/tenders?' + p.toString());
  },
  getTender(id) { return getJson('/api/tenders?id=' + encodeURIComponent(id)); },
};
