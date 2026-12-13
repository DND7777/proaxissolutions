// eTenders (National Treasury OCDS API) -> Bid Desk tender records.
// Pure logic only: no Netlify or storage imports, so it runs in unit tests as-is.
// API: GET {base}/api/OCDSReleases?dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD&PageNumber=1
// returns an OCDS release package; further pages are linked from links.next.
import { groupFor, PROVINCES, GROUP_IDS, WITHIN, PAGE_SIZE } from '../../public/app/shared.js';

export const DEFAULT_BASE = 'https://ocds-api.etenders.gov.za';
const DAY = 86400000;
const SAST_MS = 2 * 3600000;

// ---------- small helpers ----------
const text = (v, max = 300) => {
  const s = String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return (cut.includes(' ') ? cut.replace(/\s+\S*$/, '') : cut) + '…';
};

const safeUrl = (u) => {
  try { const x = new URL(String(u)); return x.protocol === 'https:' ? x.href : null; } catch { return null; }
};

// eTenders stores South African wall-clock times but labels them "Z" (about half of all
// tenders "close at 11:00Z", which is 11:00 in South Africa). Read a bare or Z time as SAST;
// honour any other explicit offset.
export const sastIso = (v) => {
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(:\d{2})?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/);
  if (!m) return null;
  const d = m[4] && m[4] !== 'Z' ? new Date(v) : new Date(`${m[1]}T${m[2]}${m[3] || ':00'}+02:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export const sastDate = (ms) => new Date(ms + SAST_MS).toISOString().slice(0, 10);
export const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

// ---------- mapping ----------
export function mapRelease(r) {
  const t = r && r.tender;
  if (!r || typeof r.ocid !== 'string' || !t || typeof t !== 'object') return null;
  const closes = sastIso(t.tenderPeriod && t.tenderPeriod.endDate);
  if (!closes) return null;
  const description = text(t.description, 2000);
  const number = text(t.title, 120);
  const b = t.briefingSession || {};
  const cp = t.contactPerson || {};
  const phone = text(cp.telephoneNumber, 40);
  const email = text(cp.email, 160);
  const conditions = text(t.specialConditions, 1000);
  const province = text(t.province, 40);
  return {
    id: r.ocid,
    released: typeof r.date === 'string' ? r.date : null,
    status: text(t.status, 20),
    number: number || r.ocid,
    title: text(description || number, 200),
    description,
    buyer: text((r.buyer && r.buyer.name) || (t.procuringEntity && t.procuringEntity.name), 160) || 'Not stated',
    province: PROVINCES.includes(province) ? province : province || 'Not stated',
    category: text(t.category, 120),
    group: groupFor(t.category),
    opens: sastIso(t.tenderPeriod && t.tenderPeriod.startDate),
    closes,
    method: text(t.procurementMethodDetails, 80),
    briefing: b.isSession ? { compulsory: b.compulsory === true, date: sastIso(b.date), venue: text(b.venue, 300) } : null,
    delivery: text(t.deliveryLocation, 300),
    conditions: /^(n\/?a|none|nil|-+)?$/i.test(conditions) ? '' : conditions,
    contact: {
      name: text(cp.name, 120),
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '',
      phone: /^[0\s-]*$/.test(phone) ? '' : phone,
    },
    docs: (Array.isArray(t.documents) ? t.documents : [])
      .map((d) => ({ title: text((d && (d.title || d.description)) || 'Tender document', 160), url: safeUrl(d && d.url) }))
      .filter((d) => d.url)
      .slice(0, 30),
  };
}

// Apply releases (any order) to the open-tender map. Newer releases win; a tender that is
// cancelled, completed or awarded leaves the map. Returns how many records changed.
export function mergeReleases(tenders, releases) {
  let changed = 0;
  for (const r of releases) {
    if (!r || typeof r.ocid !== 'string') continue;
    const prev = tenders[r.ocid];
    if (prev && prev.released && typeof r.date === 'string' && r.date < prev.released) continue;
    if (!r.tender) {
      const done = (Array.isArray(r.awards) && r.awards.length) || (Array.isArray(r.contracts) && r.contracts.length);
      if (prev && done) { delete tenders[r.ocid]; changed++; }
      continue;
    }
    if (r.tender.status && r.tender.status !== 'active') {
      if (prev) { delete tenders[r.ocid]; changed++; }
      continue;
    }
    const m = mapRelease(r);
    if (!m) continue;
    tenders[r.ocid] = m;
    changed++;
  }
  return changed;
}

export function prune(tenders, now) {
  let n = 0;
  for (const [id, t] of Object.entries(tenders)) {
    if (!(Date.parse(t.closes) > now)) { delete tenders[id]; n++; }
  }
  return n;
}

// ---------- fetching ----------
export async function fetchWindow({ base, from, to, deadline, fetchImpl = fetch, maxPages = 200 }) {
  const origin = new URL(base);
  let url = new URL('/api/OCDSReleases', origin);
  url.search = new URLSearchParams({ dateFrom: from, dateTo: to, PageNumber: '1' }).toString();
  const releases = [];
  let pages = 0;
  while (url) {
    const left = deadline - Date.now();
    if (left < 3000) return { releases, pages, complete: false };
    const res = await fetchImpl(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(Math.max(1000, Math.min(left - 1500, 15000))),
    });
    if (!res.ok) throw new Error(`eTenders returned ${res.status} for ${from}..${to} page ${pages + 1}`);
    const pkg = await res.json();
    const batch = Array.isArray(pkg && pkg.releases) ? pkg.releases : [];
    releases.push(...batch);
    pages++;
    const next = pkg && pkg.links && pkg.links.next;
    if (!next || !batch.length || pages >= maxPages) break;
    const n = new URL(next, origin);
    if (n.origin !== origin.origin) throw new Error('eTenders next link points to another host');
    url = n;
  }
  return { releases, pages, complete: true };
}

// One sync run: resume from the last fully synced day (minus 2 days of overlap for late
// edits), walk forward in 7-day windows until today or until the time budget runs out.
// load()/save() are injected so this stays storage-agnostic.
export async function runSync({ load, save, base = DEFAULT_BASE, now = Date.now(), budgetMs = 22000, backfillDays = 70, fetchImpl = fetch }) {
  // `now` is the logical clock (which days count as today); the budget is wall-clock time.
  const deadline = Date.now() + budgetMs;
  const state = (await load()) || {};
  state.tenders = state.tenders && typeof state.tenders === 'object' ? state.tenders : {};
  const today = sastDate(now);
  let from = state.syncedThrough ? addDays(state.syncedThrough, -2) : addDays(today, -backfillDays);
  const run = { at: new Date(now).toISOString(), windows: 0, pages: 0, fetched: 0, changed: 0, complete: true, error: null };
  try {
    while (from <= today) {
      const to = addDays(from, 6) < today ? addDays(from, 6) : today;
      const w = await fetchWindow({ base, from, to, deadline, fetchImpl });
      run.pages += w.pages;
      run.fetched += w.releases.length;
      run.changed += mergeReleases(state.tenders, w.releases);
      if (!w.complete) { run.complete = false; break; }
      if (!state.syncedThrough || to > state.syncedThrough) state.syncedThrough = to;
      run.windows++;
      from = addDays(to, 1);
    }
  } catch (e) {
    run.complete = false;
    run.error = text(e && e.message ? e.message : e, 300);
  }
  run.pruned = prune(state.tenders, now);
  run.open = Object.keys(state.tenders).length;
  if (run.windows > 0) state.updatedAt = run.at;
  state.lastRun = run;
  await save(state);
  return run;
}

// ---------- querying ----------
const OCID = /^ocds-[a-z0-9]+-[A-Za-z0-9-]{1,60}$/;

export function parseQuery(sp) {
  const get = (k) => (sp.get(k) || '').trim();
  const out = { q: get('q'), province: get('province'), groups: [], within: 0, page: 1, id: get('id') };
  if (out.q.length > 80) return { error: 'Search is limited to 80 characters.' };
  if (out.province && !PROVINCES.includes(out.province)) return { error: 'Unknown province.' };
  const g = get('groups');
  if (g) {
    out.groups = [...new Set(g.split(','))].slice(0, GROUP_IDS.length);
    if (out.groups.some((x) => !GROUP_IDS.includes(x))) return { error: 'Unknown category group.' };
  }
  const w = get('within');
  if (w) { out.within = Number(w); if (!WITHIN.includes(out.within)) return { error: 'Unknown closing window.' }; }
  const p = get('page');
  if (p) { out.page = Number(p); if (!Number.isInteger(out.page) || out.page < 1 || out.page > 1000) return { error: 'Bad page number.' }; }
  if (out.id && !OCID.test(out.id)) return { error: 'Bad tender id.' };
  return { value: out };
}

const listView = ({ description, docs, contact, conditions, delivery, released, status, ...rest }) => rest;

export function queryTenders(all, query, now) {
  const today = Date.parse(sastDate(now) + 'T00:00:00+02:00');
  const terms = query.q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = all
    .filter((t) => Date.parse(t.closes) > now)
    .filter((t) => !query.province || t.province === query.province)
    .filter((t) => !query.groups.length || query.groups.includes(t.group))
    .filter((t) => !query.within || Date.parse(t.closes) < today + (query.within + 1) * DAY)
    .filter((t) => {
      if (!terms.length) return true;
      const hay = `${t.number} ${t.title} ${t.description} ${t.buyer} ${t.category} ${t.delivery}`.toLowerCase();
      return terms.every((w) => hay.includes(w));
    })
    .sort((a, b) => Date.parse(a.closes) - Date.parse(b.closes) || a.id.localeCompare(b.id));
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const page = Math.min(query.page, pages);
  return {
    total: list.length,
    page,
    pages,
    pageSize: PAGE_SIZE,
    items: list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(listView),
  };
}
