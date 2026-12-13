// Bid Desk app.
// Tenders come live from /api/tenders (National Treasury eTenders data, synced hourly).
// Company details, document records and bids are kept through api.js: on this device for now,
// in a Bid Desk account once accounts launch.
import { docTypes, forms, SYSTEMS, GOAL_PRESETS, MAX_ROWS, COMPANY_FIELDS } from './constants.js';
import { PROVINCES, GROUPS, GROUP_IDS, groupLabel, WITHIN } from './shared.js';
import { api, ApiError } from './api.js';

const DAY = 86400000;
const TZ = 'Africa/Johannesburg';
const view = document.getElementById('view');
const toastEl = document.getElementById('toast');
const storeBanner = document.getElementById('store-error');

let data = await api.loadAll();
if (api.storageBlocked) storeBanner.hidden = false;

// ---------- helpers ----------
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isYmd = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const ymdFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const ymd = (v) => (isYmd(v) ? v : ymdFmt.format(new Date(v)));
const asDate = (v) => new Date(isYmd(v) ? v + 'T12:00:00+02:00' : v);
const daysUntil = (v) => Math.round((Date.parse(ymd(v)) - Date.parse(ymd(Date.now()))) / DAY);
const fmtDate = (v) => asDate(v).toLocaleDateString('en-ZA', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' });
const fmtShort = (v) => asDate(v).toLocaleDateString('en-ZA', { timeZone: TZ, day: 'numeric', month: 'short' });
const fmtTime = (v) => new Date(v).toLocaleTimeString('en-ZA', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const fmtSize = (b) => (b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');
const rand = (n) => 'R ' + (Number.isFinite(n) ? n : 0).toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v) => parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const isClosed = (iso) => !(Date.parse(iso) > Date.now());
const closesText = (iso) => {
  if (isClosed(iso)) return 'Closed';
  const d = daysUntil(iso);
  if (d <= 0) return 'Closes today';
  if (d === 1) return 'Closes tomorrow';
  return `In ${d} days`;
};
const urgent = (iso) => !isClosed(iso) && daysUntil(iso) <= 5;
const ago = (iso) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(m)) return '';
  if (m < 2) return 'just now';
  if (m < 60) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 48) return plural(h, 'hour') + ' ago';
  return plural(Math.round(h / 24), 'day') + ' ago';
};
const safeHref = (u) => (typeof u === 'string' && u.startsWith('https://') ? esc(u) : '');

// Inline style attributes are blocked by the CSP, so bar widths are set after rendering.
const paint = (el, html) => {
  el.innerHTML = html;
  el.querySelectorAll('[data-scale]').forEach((s) => { s.style.transform = `scaleX(${Math.min(1, Math.max(0, Number(s.dataset.scale) || 0))})`; });
};

const docStatus = (id) => {
  const d = data.docs[id];
  const type = docTypes.find((t) => t.id === id);
  if (!d) return { key: 'missing', ready: false, text: 'Missing' };
  if (type.expires && !d.expires) return { key: 'nodate', ready: false, text: 'Add the date it is valid until' };
  if (type.expires && d.expires) {
    const left = daysUntil(d.expires);
    if (left < 0) return { key: 'expired', ready: false, text: `Expired on ${fmtDate(d.expires)}` };
    if (left <= 30) return { key: 'soon', ready: true, text: `Valid, expires in ${plural(left, 'day')}` };
    return { key: 'ok', ready: true, text: `Valid until ${fmtDate(d.expires)}` };
  }
  return { key: 'ok', ready: true, text: 'Recorded' };
};

const formDone = (bid, id) => !!(bid && bid.forms && bid.forms[id] && bid.forms[id].done);
const formData = (bid, id) => (bid && bid.forms && bid.forms[id] && typeof bid.forms[id].data === 'object' && bid.forms[id].data) || {};
const bidProgress = (bid) => {
  const docsReady = docTypes.filter((t) => docStatus(t.id).ready).length;
  const formsReady = forms.filter((f) => formDone(bid, f.id)).length;
  const total = docTypes.length + forms.length;
  return { done: docsReady + formsReady, total, ready: docsReady + formsReady === total };
};
const statusWord = { preparing: 'Preparing', submitted: 'Submitted', won: 'Awarded', lost: 'Not awarded' };
const bidCount = () => Object.keys(data.bids).length;

// Pricing rows and goal rows, read defensively because they may come from an imported file.
const priceRows = (bid) => {
  const items = formData(bid, 'price').items;
  return Array.isArray(items) ? items.slice(0, MAX_ROWS).map((i) => ({ d: String(i && i.d || ''), q: String(i && i.q || ''), p: String(i && i.p || '') })) : [];
};
const priceTotal = (rows) => rows.reduce((s, r) => { const q = num(r.q); const p = num(r.p); return s + (q > 0 && p > 0 ? q * p : 0); }, 0);
const goalState = (bid) => {
  const d = formData(bid, 'sbd61');
  const system = SYSTEMS[d.system] ? d.system : '80/20';
  const goals = Array.isArray(d.goals)
    ? d.goals.slice(0, MAX_ROWS).map((g) => ({ label: String(g && g.label || ''), points: String(g && g.points != null ? g.points : ''), claim: !!(g && g.claim) }))
    : GOAL_PRESETS[system].map((g) => ({ label: g.label, points: String(g.points), claim: false }));
  return { system, goals, preset: !Array.isArray(d.goals) };
};

// ---------- persistence ----------
const persist = async (promise) => {
  try { await promise; } catch (e) { console.error(e); toast('That change could not be saved. Try again.'); throw e; }
  if (api.storageBlocked) storeBanner.hidden = false;
};
const saveBid = (id) => persist(api.saveBid(id, data.bids[id]));

// ---------- toast ----------
let toastTimer;
const toast = (msg, undo) => {
  clearTimeout(toastTimer);
  toastEl.innerHTML = `<p>${esc(msg)}</p>${undo ? '<button type="button" class="btn btn--quiet btn--s" data-undo>Undo</button>' : ''}`;
  toastEl.hidden = false;
  if (undo) toastEl.querySelector('[data-undo]').addEventListener('click', () => { undo(); toastEl.hidden = true; });
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, undo ? 7000 : 4000);
};

// ---------- router ----------
const parse = () => {
  const h = location.hash.replace(/^#\/?/, '') || 'tenders';
  const [path, query = ''] = h.split('?');
  const [name, ...rest] = path.split('/');
  return { name, id: decodeURIComponent(rest.join('/')), q: new URLSearchParams(query) };
};
const setNav = (name) => {
  const map = { tender: 'tenders', bid: 'bids' };
  const cur = map[name] || name;
  document.querySelectorAll('.topbar__nav a').forEach((a) => {
    if (a.dataset.nav === cur) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const n = bidCount();
  document.getElementById('bid-count').textContent = n ? `(${n})` : '';
};
let renderToken = 0;
const isCurrent = (token) => token === renderToken;
const focusHeading = () => {
  const h1 = view.querySelector('h1');
  if (h1 && render.moved) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
};
async function render() {
  const token = ++renderToken;
  const r = parse();
  setNav(r.name);
  const routes = { tenders: renderTenders, tender: renderTender, documents: renderDocuments, bids: renderBids, bid: renderBid, account: renderAccount };
  window.scrollTo(0, 0);
  await (routes[r.name] || renderTenders)(r, token);
  if (isCurrent(token)) { focusHeading(); render.moved = true; }
}
window.addEventListener('hashchange', () => { openForm = null; draft = null; render(); });

const skeleton = (rows = 5) => `<div class="skeleton" aria-hidden="true">${'<div class="skeleton__row"><span></span><span></span><span></span></div>'.repeat(rows)}</div>`;
const errorBox = (e, retryId) => `<div class="empty" role="alert"><h2>${e.code === 'not_ready' ? 'Tenders are still loading' : 'Tenders could not load'}</h2><p>${esc(e.message)}</p><button class="btn" type="button" id="${retryId}">Try again</button></div>`;

// ---------- tenders ----------
function tenderFilters(q) {
  const mine = data.company.groups || [];
  const pick = (v, ok) => (ok.includes(v) ? v : '');
  const groupDefault = mine.length ? 'mine' : 'all';
  let group = q.get('group') || groupDefault;
  if (!['mine', 'all', ...GROUP_IDS].includes(group) || (group === 'mine' && !mine.length)) group = groupDefault;
  const page = Math.max(1, Math.min(1000, parseInt(q.get('page'), 10) || 1));
  return {
    q: (q.get('q') || '').trim().slice(0, 80),
    province: pick(q.get('province') || '', PROVINCES),
    within: pick(q.get('within') || '', WITHIN.map(String)),
    group, groupDefault, page, mine,
  };
}
const filtersHash = (f, page) => {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.province) p.set('province', f.province);
  if (f.group !== f.groupDefault) p.set('group', f.group);
  if (f.within) p.set('within', f.within);
  if (page > 1) p.set('page', String(page));
  const qs = p.toString();
  return '#tenders' + (qs ? '?' + qs : '');
};
const fitText = (t) => {
  const mine = data.company.groups || [];
  const parts = [];
  if (mine.includes(t.group)) parts.push(`Your category: ${groupLabel(t.group).toLowerCase()}`);
  if (data.company.province && (t.province === data.company.province)) parts.push('in your province');
  return parts.length ? parts.join(', ') : groupLabel(t.group);
};

async function renderTenders(r, token) {
  const f = tenderFilters(r.q);
  const opt = (v, cur, label) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label || v)}</option>`;
  const groupOpts = [
    ...(f.mine.length ? [opt('mine', f.group, `My categories (${f.mine.length})`)] : []),
    opt('all', f.group, 'All categories'),
    ...GROUPS.map((g) => opt(g.id, f.group, g.label)),
  ].join('');
  paint(view, `
    <div class="screen-head">
      <div>
        <h1>${f.mine.length ? 'Tenders that fit' : 'Open tenders'}</h1>
        <p class="screen-head__sub">Live from the National Treasury eTenders portal. ${f.mine.length ? `Matched to ${esc(data.company.name || 'your business')}: ${esc(f.mine.map(groupLabel).join(', ').toLowerCase())}.` : ''}</p>
      </div>
    </div>
    ${f.mine.length ? '' : '<p class="tip">Tell Bid Desk what your business does and it will show the tenders that fit first. <a href="#documents?focus=categories">Choose your categories</a>.</p>'}
    <form class="filters" id="filters" role="search" aria-label="Filter tenders">
      <div class="field"><label for="f-q">Search</label><input id="f-q" name="q" type="search" value="${esc(f.q)}" placeholder="Department, item or tender number" autocomplete="off" maxlength="80"></div>
      <div class="field"><label for="f-province">Province</label><select id="f-province" name="province">${opt('', f.province, 'All provinces')}${PROVINCES.map((p) => opt(p, f.province)).join('')}</select></div>
      <div class="field"><label for="f-group">Category</label><select id="f-group" name="group">${groupOpts}</select></div>
      <div class="field"><label for="f-within">Closing</label><select id="f-within" name="within">${opt('', f.within, 'Any date')}${WITHIN.map((d) => opt(String(d), f.within, `Within ${d} days`)).join('')}</select></div>
    </form>
    <div id="tender-results" aria-live="polite"></div>`);

  const form = document.getElementById('filters');
  const out = document.getElementById('tender-results');
  const current = () => {
    const fd = new FormData(form);
    return { ...f, q: String(fd.get('q') || '').trim().slice(0, 80), province: String(fd.get('province') || ''), group: String(fd.get('group') || f.groupDefault), within: String(fd.get('within') || '') };
  };
  const apply = () => {
    const nf = current();
    history.replaceState(null, '', filtersHash(nf, 1));
    draw(nf, 1, token);
  };
  form.addEventListener('change', apply);
  let t; form.querySelector('#f-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(apply, 350); });
  form.addEventListener('submit', (e) => { e.preventDefault(); apply(); });

  let drawSeq = 0;
  async function draw(ff, page, tok) {
    const seq = ++drawSeq;
    out.setAttribute('aria-busy', 'true');
    paint(out, `<p class="count">Finding tenders…</p>${skeleton()}`);
    const groups = ff.group === 'mine' ? ff.mine : ff.group === 'all' ? [] : [ff.group];
    let res;
    try {
      res = await api.listTenders({ q: ff.q, province: ff.province, groups, within: ff.within, page });
    } catch (e) {
      if (!isCurrent(tok) || seq !== drawSeq) return;
      out.removeAttribute('aria-busy');
      paint(out, errorBox(e, 'retry-tenders'));
      document.getElementById('retry-tenders').addEventListener('click', () => draw(ff, page, tok));
      return;
    }
    if (!isCurrent(tok) || seq !== drawSeq) return;
    out.removeAttribute('aria-busy');
    const updated = res.updatedAt ? `Updated ${ago(res.updatedAt)}.` : '';
    if (!res.items.length) {
      paint(out, `<div class="empty"><h2>No open tenders match these filters</h2><p>Try a wider closing date, another province or all categories. ${esc(updated)}</p><a class="btn btn--quiet" href="#tenders?group=all">Show all open tenders</a></div>`);
      return;
    }
    const pager = res.pages > 1 ? `<nav class="pager" aria-label="Result pages">
        ${res.page > 1 ? `<a class="btn btn--quiet btn--s" href="${esc(filtersHash(ff, res.page - 1))}">Previous</a>` : ''}
        <span>Page ${res.page} of ${res.pages}</span>
        ${res.page < res.pages ? `<a class="btn btn--quiet btn--s" href="${esc(filtersHash(ff, res.page + 1))}">Next</a>` : ''}
      </nav>` : '';
    paint(out, `
      <p class="count">${plural(res.total, 'open tender')}, soonest closing first. ${esc(updated)} Always check the official tender document before you bid.</p>
      <table class="register">
        <thead><tr><th scope="col">Tender</th><th scope="col">Province</th><th scope="col">Closes</th><th scope="col">Why it fits</th><th scope="col"><span class="visually-hidden">Action</span></th></tr></thead>
        <tbody>${res.items.map((x) => {
          const bid = data.bids[x.id];
          return `<tr>
            <td data-label="Tender"><span class="num mono">${esc(x.number)}</span><a class="row-title" href="#tender/${encodeURIComponent(x.id)}">${esc(x.title)}</a><span class="sub">${esc(x.buyer)}</span></td>
            <td data-label="Province">${esc(x.province)}</td>
            <td data-label="Closes"><span class="num">${fmtShort(x.closes)}, ${fmtTime(x.closes)}</span><span class="sub${urgent(x.closes) ? ' pencil' : ''}">${closesText(x.closes)}</span></td>
            <td data-label="Why it fits">${esc(fitText(x))}</td>
            <td class="act">${bid ? `<a class="btn btn--quiet btn--s" href="#bid/${encodeURIComponent(x.id)}">Continue bid</a>` : `<a class="btn btn--quiet btn--s" href="#tender/${encodeURIComponent(x.id)}">View tender</a>`}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
      ${pager}`);
  }
  await draw(f, f.page, token);
}

// ---------- one tender ----------
const snapshot = (t) => ({ id: t.id, number: t.number, title: t.title, buyer: t.buyer, province: t.province, category: t.category, closes: t.closes });
const needsList = (bid) => {
  const docRows = docTypes.map((d) => { const s = docStatus(d.id); return `<li class="check ${s.ready ? 'is-ok' : 'is-todo'}"><span class="check__mark" aria-hidden="true"></span><span>${esc(d.name)}</span><span class="check__state${s.ready ? '' : ' pencil'}">${s.ready ? 'In your documents' : esc(s.text)}</span></li>`; }).join('');
  return `<h3 class="block-head">Company documents</h3>
    <ul class="checks">${docRows}</ul>
    <p class="note"><a href="#documents">Go to your documents</a> to add or replace one.</p>
    <h3 class="block-head">Forms Bid Desk fills in with you</h3>
    <ul class="checks">${forms.map((f) => `<li class="check ${formDone(bid, f.id) ? 'is-ok' : 'is-todo'}"><span class="check__mark" aria-hidden="true"></span><span><span class="mono">${f.name}</span> ${esc(f.title)}</span><span class="check__state">${formDone(bid, f.id) ? 'Done' : 'To fill in'}</span></li>`).join('')}</ul>`;
};

async function renderTender(r, token) {
  paint(view, `<p class="crumb"><a href="#tenders">Back to tenders</a></p><p class="count" aria-busy="true">Loading the tender…</p>${skeleton(3)}`);
  let t;
  try {
    ({ tender: t } = await api.getTender(r.id));
  } catch (e) {
    if (!isCurrent(token)) return;
    const bid = data.bids[r.id];
    if (e.status === 404 || e.status === 400) {
      return notFound(bid ? 'This tender has closed or is no longer listed on eTenders. Your bid is still saved.' : 'This tender has closed or is no longer listed on eTenders.', bid ? `#bid/${encodeURIComponent(r.id)}` : '', bid ? 'Open your bid' : '');
    }
    paint(view, `<p class="crumb"><a href="#tenders">Back to tenders</a></p>${errorBox(e, 'retry-tender')}`);
    document.getElementById('retry-tender').addEventListener('click', () => render());
    return;
  }
  if (!isCurrent(token)) return;
  const bid = data.bids[t.id];
  const b = t.briefing;
  const briefing = b ? `${b.compulsory ? 'Compulsory' : 'Not compulsory'}${b.date ? `, ${fmtDate(b.date)} at ${fmtTime(b.date)}` : ''}${b.venue ? `<span class="sub">${esc(b.venue)}</span>` : ''}` : 'No briefing session';
  const contact = [t.contact.name && esc(t.contact.name), t.contact.email && `<a href="mailto:${esc(t.contact.email)}">${esc(t.contact.email)}</a>`, t.contact.phone && `<a href="tel:${esc(t.contact.phone.replace(/[^\d+]/g, ''))}">${esc(t.contact.phone)}</a>`].filter(Boolean).join('<br>') || 'Not given';
  paint(view, `
    <p class="crumb"><a href="#tenders">Back to tenders</a></p>
    <div class="screen-head">
      <div><p class="num mono">${esc(t.number)}</p><h1>${esc(t.title)}</h1></div>
      <div class="screen-head__act">${bid ? `<a class="btn" href="#bid/${encodeURIComponent(t.id)}">Continue this bid</a>` : '<button class="btn" type="button" id="start-bid">Start this bid</button>'}</div>
    </div>
    <p class="tip">Bid Desk copies these details from the National Treasury eTenders portal, which depends on each department’s data. Read the official tender documents below before you bid.</p>
    <div class="two">
      <section aria-labelledby="h-facts">
        <h2 id="h-facts">The tender</h2>
        <dl class="titleblock">
          <div><dt>Department or entity</dt><dd>${esc(t.buyer)}</dd></div>
          <div><dt>Province</dt><dd>${esc(t.province)}</dd></div>
          <div><dt>Closes</dt><dd>${fmtDate(t.closes)}, ${fmtTime(t.closes)} <span class="sub${urgent(t.closes) ? ' pencil' : ''}">${closesText(t.closes)}</span></dd></div>
          <div><dt>Briefing session</dt><dd>${briefing}</dd></div>
          <div><dt>Type</dt><dd>${esc(t.method || 'Not stated')}</dd></div>
          <div><dt>Category</dt><dd>${esc(t.category || 'Not stated')}</dd></div>
          ${t.delivery ? `<div class="titleblock__wide"><dt>Delivery or site</dt><dd>${esc(t.delivery)}</dd></div>` : ''}
          <div class="titleblock__wide"><dt>Enquiries</dt><dd>${contact}</dd></div>
        </dl>
        ${t.description && t.description !== t.title ? `<h3 class="block-head">What they are buying</h3><p class="prose">${esc(t.description)}</p>` : ''}
        ${t.conditions ? `<h3 class="block-head">Special conditions</h3><p class="prose">${esc(t.conditions)}</p>` : ''}
        <h3 class="block-head">Official tender documents</h3>
        ${t.docs.length ? `<ul class="doclinks">${t.docs.map((d) => safeHref(d.url) ? `<li><a href="${safeHref(d.url)}" target="_blank" rel="noopener noreferrer">${esc(d.title)}</a></li>` : '').join('')}</ul>` : '<p class="note">No documents were published with this listing. Contact the department above.</p>'}
      </section>
      <section aria-labelledby="h-need">
        <h2 id="h-need">What you need to send</h2>
        ${needsList(bid)}
      </section>
    </div>`);
  const btn = document.getElementById('start-bid');
  if (btn) btn.addEventListener('click', async () => {
    data.bids[t.id] = { created: new Date().toISOString(), status: 'preparing', tender: snapshot(t), forms: {} };
    try { await saveBid(t.id); } catch { delete data.bids[t.id]; return; }
    toast('Bid started. Your company details are already filled in where they can be.');
    location.hash = '#bid/' + encodeURIComponent(t.id);
  });
}

// ---------- documents and company details ----------
function renderDocuments(r) {
  const c = data.company;
  const field = (id, label, val, attrs = '') => `<div class="cell${id === 'address' ? ' cell--wide' : ''}"><label for="c-${id}">${label}</label><input id="c-${id}" name="${id}" value="${esc(val)}" ${attrs}></div>`;
  const mine = c.groups || [];
  paint(view, `
    <div class="screen-head">
      <div><h1>Your documents</h1><p class="screen-head__sub">Record each one once. Bid Desk checks them on every bid and warns you before they expire.</p></div>
    </div>
    <p class="tip">For now Bid Desk records each document’s name and the date it is valid until, so it can track expiry. Keep the files themselves on your device; secure upload arrives with Bid Desk accounts.</p>
    <table class="register docs">
      <thead><tr><th scope="col">Document</th><th scope="col">Status</th><th scope="col">Valid until</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
      <tbody>${docTypes.map((d) => {
        const doc = data.docs[d.id]; const s = docStatus(d.id);
        return `<tr data-doc="${d.id}">
          <td data-label="Document"><span class="row-title">${esc(d.name)}</span><span class="sub">${esc(d.help)}</span>${doc ? `<span class="sub file">${esc(doc.file)}, ${fmtSize(doc.size)}</span>` : ''}</td>
          <td data-label="Status"><span class="state state--${s.key}">${esc(s.text)}</span></td>
          <td data-label="Valid until">${d.expires ? (doc ? `<label class="visually-hidden" for="exp-${d.id}">${esc(d.name)} valid until</label><input class="date" type="date" id="exp-${d.id}" data-exp="${d.id}" value="${esc(doc.expires || '')}">` : '<span class="sub">After you add it</span>') : '<span class="sub">Does not expire</span>'}</td>
          <td class="act">
            <label class="btn ${doc ? 'btn--quiet' : ''} btn--s upload"><input type="file" accept="application/pdf,image/jpeg,image/png" data-upload="${d.id}" class="upload__input" aria-label="${esc((doc ? 'Replace ' : 'Add ') + d.name)}"><span>${doc ? 'Replace' : 'Choose file or photo'}</span></label>
            ${doc ? `<button type="button" class="btn btn--text btn--s" data-remove="${d.id}">Remove</button>` : ''}
          </td></tr>`;
      }).join('')}</tbody>
    </table>
    <section class="company" aria-labelledby="h-company">
      <h2 id="h-company">Company details</h2>
      <p class="screen-head__sub">These go onto your SBD forms and decide which tenders Bid Desk shows first.</p>
      <form id="company" class="block" novalidate>
        ${field('name', 'Registered company name', c.name, 'autocomplete="organization" required maxlength="160"')}
        ${field('reg', 'CIPC registration number', c.reg, 'required maxlength="20" pattern="[0-9]{4}/[0-9]{6}/[0-9]{2}" placeholder="2024/123456/07"')}
        ${field('csd', 'CSD supplier number', c.csd, 'required maxlength="11" pattern="MAAA[0-9]{7}" placeholder="MAAA0000000"')}
        ${field('taxPin', 'Tax compliance PIN', c.taxPin, 'required maxlength="40"')}
        ${field('bbbee', 'B-BBEE status', c.bbbee, 'maxlength="80" placeholder="Level 1 (EME affidavit)"')}
        ${field('contact', 'Contact person', c.contact, 'autocomplete="name" required maxlength="120"')}
        ${field('phone', 'Phone', c.phone, 'type="tel" autocomplete="tel" inputmode="tel" required maxlength="20" pattern="[0-9 +\\(\\)\\-]{9,20}"')}
        ${field('email', 'Email', c.email, 'type="email" autocomplete="email" required maxlength="160"')}
        ${field('address', 'Business address', c.address, 'autocomplete="street-address" maxlength="300"')}
        <div class="cell"><label for="c-province">Province you are based in</label><select id="c-province" name="province"><option value="">Choose a province</option>${PROVINCES.filter((p) => p !== 'National').map((p) => `<option${p === c.province ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
        <fieldset class="goals cell--wide" id="categories"><legend>What your business does</legend>
          <p class="help-plain">Tick every kind of work you can deliver. Bid Desk shows these tenders first.</p>
          <div class="cats">${GROUPS.map((g) => `<label class="goal"><input type="checkbox" name="groups" value="${g.id}"${mine.includes(g.id) ? ' checked' : ''}><span>${esc(g.label)}</span></label>`).join('')}</div>
        </fieldset>
        <div class="block__foot"><p id="company-help" class="help" aria-live="polite"></p><button class="btn" type="submit">Save company details</button></div>
      </form>
    </section>`);

  view.querySelectorAll('[data-upload]').forEach((inp) => inp.addEventListener('change', async () => {
    const f = inp.files && inp.files[0]; if (!f) return;
    const id = inp.dataset.upload;
    if (!/^(application\/pdf|image\/jpeg|image\/png)$/.test(f.type)) { toast('Choose a PDF, JPG or PNG file.'); inp.value = ''; return; }
    if (f.size > 10e6) { toast('That file is over 10 MB. Take the photo again at a lower size, or save it as a PDF.'); inp.value = ''; return; }
    const prev = data.docs[id];
    data.docs[id] = { file: f.name.slice(0, 200), size: f.size, uploaded: new Date().toISOString(), expires: prev ? prev.expires : '' };
    try { await persist(api.saveDocument(id, data.docs[id])); } catch { if (prev) data.docs[id] = prev; else delete data.docs[id]; return; }
    const type = docTypes.find((t) => t.id === id);
    renderDocuments(r);
    toast(type.expires ? `${type.name} recorded. Now add the date it is valid until.` : `${type.name} recorded.`);
    const exp = document.getElementById('exp-' + id); if (exp) exp.focus();
  }));
  view.querySelectorAll('[data-exp]').forEach((inp) => inp.addEventListener('change', async () => {
    const id = inp.dataset.exp;
    if (inp.value && !isYmd(inp.value)) return;
    data.docs[id].expires = inp.value;
    try { await persist(api.saveDocument(id, data.docs[id])); } catch { return; }
    const row = inp.closest('tr'); const s = docStatus(id);
    row.querySelector('.state').className = 'state state--' + s.key; row.querySelector('.state').textContent = s.text;
    toast('Date saved.');
  }));
  view.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.remove; const prev = data.docs[id];
    delete data.docs[id];
    try { await persist(api.saveDocument(id, null)); } catch { data.docs[id] = prev; return; }
    renderDocuments(r);
    toast(`${docTypes.find((t) => t.id === id).name} removed.`, async () => { data.docs[id] = prev; await persist(api.saveDocument(id, prev)); renderDocuments(r); });
  }));

  const cf = document.getElementById('company');
  const help = document.getElementById('company-help');
  cf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const inputs = [...cf.querySelectorAll('input:not([type=checkbox])')];
    inputs.forEach((el) => { el.value = el.value.trim(); el.toggleAttribute('aria-invalid', !el.checkValidity()); });
    const bad = inputs.find((el) => !el.checkValidity());
    if (bad) {
      const msgs = {
        csd: 'That CSD number looks wrong. It is MAAA followed by 7 digits, for example MAAA0000000.',
        reg: 'That registration number looks wrong. It looks like 2024/123456/07.',
        email: 'That email address looks wrong.',
        phone: 'That phone number looks wrong. Use digits only, for example 010 000 0000.',
      };
      help.textContent = bad.value && msgs[bad.name] ? msgs[bad.name] : `Please fill in “${bad.labels[0].textContent}”.`;
      bad.focus(); return;
    }
    const next = { ...data.company };
    const fd = new FormData(cf);
    for (const k of COMPANY_FIELDS) next[k] = String(fd.get(k) || '').trim();
    next.groups = fd.getAll('groups').map(String).filter((g) => GROUP_IDS.includes(g));
    const prev = data.company;
    data.company = next;
    try { await persist(api.saveCompany(next)); } catch { data.company = prev; return; }
    help.textContent = '';
    toast(next.groups.length ? 'Company details saved. Tenders are now matched to your categories.' : 'Company details saved. Tick what your business does to see matched tenders.');
  });

  if (r.q.get('focus') === 'categories') {
    const cat = document.getElementById('categories');
    requestAnimationFrame(() => { cat.scrollIntoView({ block: 'start' }); const first = cat.querySelector('input'); if (first) first.focus({ preventScroll: true }); });
  }
}

// ---------- my bids ----------
function renderBids() {
  const ids = Object.keys(data.bids).sort((a, b) => Date.parse(data.bids[a].tender.closes) - Date.parse(data.bids[b].tender.closes));
  paint(view, `
    <div class="screen-head"><div><h1>My bids</h1><p class="screen-head__sub">Every bid you have started, with what is still missing.</p></div></div>
    ${!ids.length ? '<div class="empty"><h2>No bids yet</h2><p>Start a bid from any tender and it will be kept here.</p><a class="btn" href="#tenders">See open tenders</a></div>' : `
    <table class="register">
      <thead><tr><th scope="col">Tender</th><th scope="col">Closes</th><th scope="col">Ready</th><th scope="col">Status</th><th scope="col"><span class="visually-hidden">Action</span></th></tr></thead>
      <tbody>${ids.map((id) => {
        const b = data.bids[id]; const t = b.tender; const p = bidProgress(b);
        return `<tr>
          <td data-label="Tender"><span class="num mono">${esc(t.number)}</span><a class="row-title" href="#bid/${encodeURIComponent(id)}">${esc(t.title)}</a><span class="sub">${esc(t.buyer)}</span></td>
          <td data-label="Closes"><span class="num">${fmtShort(t.closes)}</span><span class="sub${urgent(t.closes) ? ' pencil' : ''}">${closesText(t.closes)}</span></td>
          <td data-label="Ready"><span class="num">${p.done} of ${p.total}</span><span class="meter" aria-hidden="true"><span data-scale="${p.done / p.total}"></span></span></td>
          <td data-label="Status">${statusWord[b.status]}</td>
          <td class="act"><a class="btn btn--quiet btn--s" href="#bid/${encodeURIComponent(id)}">Open</a></td></tr>`;
      }).join('')}</tbody>
    </table>`}`);
}

// ---------- one bid ----------
let openForm = null;
let draft = null; // unsaved rows of the open SBD 6.1 or pricing form while rows are added or removed

function renderBid(r) {
  const bid = data.bids[r.id];
  if (!bid) { location.replace('#tender/' + encodeURIComponent(r.id)); return; }
  const t = bid.tender;
  const p = bidProgress(bid);
  const docsLeft = docTypes.filter((d) => !docStatus(d.id).ready);
  const closed = isClosed(t.closes);

  const formRow = (f) => {
    const done = formDone(bid, f.id);
    const isOpen = openForm === f.id;
    return `<li class="check ${done ? 'is-ok' : 'is-todo'}" data-form-row="${f.id}">
      <span class="check__mark" aria-hidden="true"></span>
      <span><span class="mono">${f.name}</span> <strong>${esc(f.title)}</strong><span class="sub">${esc(f.help)}</span></span>
      <span class="check__act"><span class="check__state">${done ? 'Done' : 'To fill in'}</span>
        <button type="button" class="btn btn--quiet btn--s" data-open="${f.id}" aria-expanded="${isOpen}" aria-controls="panel-${f.id}"${bid.status !== 'preparing' ? ' disabled' : ''}>${isOpen ? 'Close' : done ? 'Check or change' : 'Fill in'}</button></span>
      <div class="panel" id="panel-${f.id}"${isOpen ? '' : ' hidden'}>${isOpen ? formBody(f.id, bid) : ''}</div>
    </li>`;
  };

  paint(view, `
    <p class="crumb"><a href="#bids">Back to my bids</a></p>
    <div class="screen-head">
      <div><p class="num mono">${esc(t.number)}</p><h1>${esc(t.title)}</h1>
        <p class="screen-head__sub">${esc(t.buyer)}. Closes ${fmtDate(t.closes)} at ${fmtTime(t.closes)}. <span class="${urgent(t.closes) || closed ? 'pencil' : ''}">${closesText(t.closes)}.</span> ${closed ? '' : `<a href="#tender/${encodeURIComponent(t.id)}">Tender details and documents</a>`}</p></div>
    </div>
    <div class="progress" role="group" aria-label="Bid progress">
      <p class="progress__fig"><span class="num">${p.done}</span> of <span class="num">${p.total}</span> ready</p>
      <div class="dimline" aria-hidden="true"><span data-scale="${p.done / p.total}"></span></div>
      <p class="progress__state">${bid.status === 'preparing' ? (p.ready ? 'Everything is ready. Print the bid pack, sign it and hand it in.' : `Still to do: ${plural(p.total - p.done, 'item')}.`) : `Status: ${statusWord[bid.status]}${bid.submitted ? `, handed in on ${fmtDate(bid.submitted)}` : ''}.`}</p>
    </div>
    <div class="two two--bid">
      <section aria-labelledby="h-forms">
        <h2 id="h-forms">Forms</h2>
        <ul class="checks checks--forms">${forms.map(formRow).join('')}</ul>
      </section>
      <section aria-labelledby="h-docs">
        <h2 id="h-docs">Company documents</h2>
        <ul class="checks">${docTypes.map((d) => { const s = docStatus(d.id); return `<li class="check ${s.ready ? 'is-ok' : 'is-todo'}"><span class="check__mark" aria-hidden="true"></span><span>${esc(d.name)}</span><span class="check__state${s.ready ? '' : ' pencil'}">${esc(s.text)}</span></li>`; }).join('')}</ul>
        ${docsLeft.length ? `<a class="btn btn--quiet" href="#documents">Fix ${plural(docsLeft.length, 'document')}</a>` : '<p class="note">All company documents are in order.</p>'}
      </section>
    </div>
    <div class="finish">
      ${bid.status === 'preparing' ? `
        <button class="btn" type="button" id="submit-bid"${p.ready ? '' : ' disabled aria-describedby="submit-why"'}>Mark as handed in</button>
        <button class="btn btn--quiet" type="button" id="print-bid">Print bid pack</button>
        <button class="btn btn--text" type="button" id="delete-bid">Delete this bid</button>
        ${p.ready ? '' : '<p id="submit-why" class="help">Finish every item above first.</p>'}` : `
        <p class="finish__q">Did you hear back?</p>
        <button class="btn btn--quiet" type="button" data-outcome="won"${bid.status === 'won' ? ' aria-pressed="true"' : ''}>We were awarded it</button>
        <button class="btn btn--quiet" type="button" data-outcome="lost"${bid.status === 'lost' ? ' aria-pressed="true"' : ''}>Not awarded</button>
        <button class="btn btn--text" type="button" id="reopen">Reopen to make changes</button>
        <button class="btn btn--quiet" type="button" id="print-bid">Print bid pack</button>`}
    </div>
    <section class="pack" aria-hidden="true">${packHtml(bid)}</section>`);

  view.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => {
    openForm = openForm === b.dataset.open ? null : b.dataset.open;
    draft = null;
    renderBid(r);
    const panel = document.getElementById('panel-' + b.dataset.open);
    if (openForm && panel) { const first = panel.querySelector('input, select, textarea'); if (first) first.focus(); }
    else document.querySelector(`[data-open="${b.dataset.open}"]`).focus();
  }));
  const panelForm = view.querySelector('.panel:not([hidden]) form');
  if (panelForm) wireForm(panelForm, bid, r);

  const update = async (change, undo, msg) => {
    const before = JSON.stringify(bid);
    change();
    try { await saveBid(r.id); } catch { data.bids[r.id] = JSON.parse(before); renderBid(r); return; }
    openForm = null; draft = null;
    renderBid(r);
    if (msg) toast(msg, undo && (async () => { data.bids[r.id] = JSON.parse(before); await saveBid(r.id); renderBid(r); }));
  };
  const sb = document.getElementById('submit-bid');
  if (sb) sb.addEventListener('click', () => update(() => { bid.status = 'submitted'; bid.submitted = new Date().toISOString(); }, true, 'Marked as handed in. Record the outcome here when you hear back.'));
  view.querySelectorAll('[data-outcome]').forEach((b) => b.addEventListener('click', () => update(() => { bid.status = b.dataset.outcome; }, false, `Recorded: ${statusWord[b.dataset.outcome].toLowerCase()}.`)));
  const ro = document.getElementById('reopen');
  if (ro) ro.addEventListener('click', () => update(() => { bid.status = 'preparing'; delete bid.submitted; }, false, 'Bid reopened.'));
  const pb = document.getElementById('print-bid');
  if (pb) pb.addEventListener('click', () => window.print());
  const del = document.getElementById('delete-bid');
  if (del) del.addEventListener('click', async () => {
    const prev = data.bids[r.id];
    delete data.bids[r.id];
    try { await persist(api.saveBid(r.id, null)); } catch { data.bids[r.id] = prev; return; }
    location.hash = '#bids';
    toast('Bid deleted.', async () => { data.bids[r.id] = prev; await saveBid(r.id); render(); });
  });
}

// ---------- the four forms ----------
function formBody(id, bid) {
  const c = data.company; const t = bid.tender; const d = formData(bid, id);
  const ro = (label, val) => `<div class="cell cell--ro"><span class="cell__label">${label}</span><span>${esc(val) || '<span class="pencil">Missing: add it in your documents</span>'}</span></div>`;
  const yn = (name, q) => `<fieldset class="yn"><legend>${q}</legend>
      <input type="radio" id="${name}-n" name="${name}" value="no"${d[name] !== 'yes' ? ' checked' : ''}><label for="${name}-n">No</label>
      <input type="radio" id="${name}-y" name="${name}" value="yes"${d[name] === 'yes' ? ' checked' : ''}><label for="${name}-y">Yes</label></fieldset>`;
  const foot = (label) => `<div class="block__foot"><p class="help" aria-live="polite"></p><button class="btn" type="submit">${label}</button></div>`;

  if (id === 'sbd1') return `<form class="block" data-form="sbd1" novalidate>
      <p class="block__intro">Filled in from your company details. Check them, then confirm.</p>
      ${ro('Bidder', c.name)}${ro('Registration number', c.reg)}${ro('CSD supplier number', c.csd)}${ro('Tax compliance PIN', c.taxPin)}${ro('B-BBEE status', c.bbbee)}${ro('Contact person', c.contact)}${ro('Phone', c.phone)}${ro('Email', c.email)}
      <div class="cell cell--wide"><label class="tick"><input type="checkbox" name="confirm" required${d.confirm ? ' checked' : ''}> These details are correct for bid ${esc(t.number)}</label></div>
      ${foot('Confirm SBD 1')}</form>`;
  if (id === 'sbd4') return `<form class="block" data-form="sbd4" novalidate>
      <p class="block__intro">Answer for the business, its directors and shareholders.</p>
      ${yn('state', 'Is anyone in the business employed by the state?')}
      ${yn('related', `Is anyone related to a person at ${esc(t.buyer)} who could influence this bid?`)}
      ${yn('other', 'Is anyone linked to another business bidding for this tender?')}
      <div class="cell cell--wide"><label for="sbd4-details">If you answered yes, give the details</label><textarea id="sbd4-details" name="details" rows="3" maxlength="2000">${esc(d.details || '')}</textarea></div>
      <div class="cell cell--wide"><label class="tick"><input type="checkbox" name="declare" required${d.declare ? ' checked' : ''}> I declare these answers are true and complete</label></div>
      ${foot('Save SBD 4')}</form>`;
  if (id === 'sbd61') {
    const g = draft && draft.form === 'sbd61' ? draft : goalState(bid);
    const max = SYSTEMS[g.system].goals;
    return `<form class="block" data-form="sbd61" novalidate>
      <p class="block__intro">Copy the points system and specific goals from the tender document${g.preset ? '. The rows below are common examples: change them to match this tender' : ''}. Tick only goals you can prove.</p>
      <fieldset class="yn"><legend>Points system in this tender</legend>
        ${Object.keys(SYSTEMS).map((s, i) => `<input type="radio" id="sys-${i}" name="system" value="${s}"${s === g.system ? ' checked' : ''}><label for="sys-${i}">${s}</label>`).join('')}
      </fieldset>
      <table class="register register--plain cell--wide rows">
        <thead><tr><th scope="col">Claim</th><th scope="col">Specific goal</th><th scope="col" class="r">Points</th><th scope="col"><span class="visually-hidden">Remove</span></th></tr></thead>
        <tbody>${g.goals.map((x, n) => `<tr data-row class="row--goal">
          <td class="c-claim" data-label="Claim"><input type="checkbox" name="claim" aria-label="Claim goal ${n + 1}"${x.claim ? ' checked' : ''}></td>
          <td class="c-label" data-label="Specific goal"><label class="visually-hidden" for="g-l-${n}">Goal ${n + 1}</label><input id="g-l-${n}" name="label" value="${esc(x.label)}" maxlength="200"></td>
          <td class="r c-pts" data-label="Points"><label class="visually-hidden" for="g-p-${n}">Points for goal ${n + 1}</label><input class="money num" id="g-p-${n}" name="points" inputmode="decimal" value="${esc(x.points)}" maxlength="5"></td>
          <td class="r c-del"><button type="button" class="btn btn--text btn--s" data-del-row="${n}">Remove</button></td></tr>`).join('')}</tbody>
      </table>
      <div class="cell cell--wide"><button type="button" class="btn btn--quiet btn--s" data-add-row${g.goals.length >= 20 ? ' disabled' : ''}>Add a goal</button></div>
      <div class="cell cell--wide total"><span class="cell__label">Points claimed</span><output class="num" name="total">0 of ${max}</output></div>
      ${foot('Save SBD 6.1')}</form>`;
  }
  if (id === 'price') {
    const rows = draft && draft.form === 'price' ? draft.items : priceRows(bid);
    const list = rows.length ? rows : [{ d: '', q: '', p: '' }];
    return `<form class="block" data-form="price" novalidate>
      <p class="block__intro">Copy each item and quantity from the tender’s pricing schedule, then enter your unit price excluding VAT. Totals add up as you type.</p>
      <table class="register register--plain cell--wide pricing rows">
        <thead><tr><th scope="col">Item</th><th scope="col" class="r">Quantity</th><th scope="col" class="r">Unit price (R)</th><th scope="col" class="r">Line total</th><th scope="col"><span class="visually-hidden">Remove</span></th></tr></thead>
        <tbody>${list.map((i, n) => `<tr data-row class="row--item">
          <td class="c-desc" data-label="Item"><label class="visually-hidden" for="i-d-${n}">Item ${n + 1}</label><input id="i-d-${n}" name="d" value="${esc(i.d)}" maxlength="300"></td>
          <td class="r c-qty" data-label="Quantity"><label class="visually-hidden" for="i-q-${n}">Quantity for item ${n + 1}</label><input class="qty num" id="i-q-${n}" name="q" inputmode="decimal" value="${esc(i.q)}" maxlength="12"></td>
          <td class="r c-price" data-label="Unit price (R)"><label class="visually-hidden" for="i-p-${n}">Unit price for item ${n + 1}</label><input class="money num" id="i-p-${n}" name="p" inputmode="decimal" value="${esc(i.p)}" maxlength="16"></td>
          <td class="r num c-line" data-line data-label="Line total"></td>
          <td class="r c-del"><button type="button" class="btn btn--text btn--s" data-del-row="${n}"${list.length === 1 ? ' disabled' : ''}>Remove</button></td></tr>`).join('')}</tbody>
        <tfoot>
          <tr><th scope="row" colspan="3" class="r">Total excluding VAT</th><td class="r num" data-sum="ex"></td><td></td></tr>
          <tr><th scope="row" colspan="3" class="r">VAT at 15%</th><td class="r num" data-sum="vat"></td><td></td></tr>
          <tr class="grand"><th scope="row" colspan="3" class="r">Total including VAT</th><td class="r num" data-sum="inc"></td><td></td></tr>
        </tfoot>
      </table>
      <div class="cell cell--wide"><button type="button" class="btn btn--quiet btn--s" data-add-row${list.length >= MAX_ROWS ? ' disabled' : ''}>Add an item</button></div>
      ${foot('Save pricing schedule')}</form>`;
  }
  return '';
}

function wireForm(form, bid, r) {
  const id = form.dataset.form; const help = form.querySelector('.help');
  const rowsOf = () => [...form.querySelectorAll('[data-row]')];
  const readGoals = () => ({
    form: 'sbd61',
    system: (form.querySelector('input[name=system]:checked') || {}).value || '80/20',
    goals: rowsOf().map((tr) => ({ label: tr.querySelector('[name=label]').value.trim(), points: tr.querySelector('[name=points]').value.trim(), claim: tr.querySelector('[name=claim]').checked })),
    preset: false,
  });
  const readItems = () => ({ form: 'price', items: rowsOf().map((tr) => ({ d: tr.querySelector('[name=d]').value.trim(), q: tr.querySelector('[name=q]').value.trim(), p: tr.querySelector('[name=p]').value.trim() })) });
  const reread = id === 'sbd61' ? readGoals : readItems;

  const finish = async (payload) => {
    const before = bid.forms[id];
    bid.forms[id] = { done: true, data: payload };
    try { await saveBid(r.id); } catch { bid.forms[id] = before; return; }
    openForm = null; draft = null;
    renderBid(r);
    toast(`${forms.find((f) => f.id === id).name} saved.`);
    const btn = document.querySelector(`[data-open="${id}"]`); if (btn) btn.focus();
  };

  // add or remove rows: keep what was typed, re-render the open panel, put focus somewhere sensible
  form.querySelectorAll('[data-add-row], [data-del-row]').forEach((b) => b.addEventListener('click', () => {
    draft = reread();
    const list = id === 'sbd61' ? draft.goals : draft.items;
    let focusIdx;
    if (b.hasAttribute('data-add-row')) { list.push(id === 'sbd61' ? { label: '', points: '', claim: false } : { d: '', q: '', p: '' }); focusIdx = list.length - 1; }
    else { list.splice(Number(b.dataset.delRow), 1); focusIdx = Math.max(0, Number(b.dataset.delRow) - 1); }
    renderBid(r);
    const target = document.getElementById(id === 'sbd61' ? `g-l-${focusIdx}` : `i-d-${focusIdx}`) || document.querySelector(`#panel-${id} [data-add-row]`);
    if (target) target.focus();
  }));

  if (id === 'sbd61') {
    const out = form.querySelector('output');
    const calc = () => {
      const g = readGoals();
      const claimed = g.goals.filter((x) => x.claim).reduce((s, x) => s + (num(x.points) > 0 ? num(x.points) : 0), 0);
      out.textContent = `${Math.round(claimed * 100) / 100} of ${SYSTEMS[g.system].goals}`;
    };
    form.addEventListener('input', calc); form.addEventListener('change', calc); calc();
  }
  if (id === 'price') {
    const calc = () => {
      let ex = 0;
      rowsOf().forEach((tr) => {
        const q = num(tr.querySelector('[name=q]').value); const p = num(tr.querySelector('[name=p]').value);
        const ok = q > 0 && p >= 0 && Number.isFinite(p);
        const line = ok ? q * p : 0; ex += line;
        tr.querySelector('[data-line]').textContent = ok ? rand(line) : '';
      });
      form.querySelector('[data-sum="ex"]').textContent = rand(ex);
      form.querySelector('[data-sum="vat"]').textContent = rand(ex * 0.15);
      form.querySelector('[data-sum="inc"]').textContent = rand(ex * 1.15);
    };
    form.addEventListener('input', calc); calc();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    const fail = (el, msg) => { help.textContent = msg; if (el) { el.setAttribute('aria-invalid', ''); el.focus(); } };
    if (id === 'sbd1') {
      const c = data.company; const miss = ['name', 'reg', 'csd', 'taxPin', 'contact', 'phone', 'email'].filter((k) => !c[k]);
      if (miss.length) return fail(null, 'Some company details are missing. Add them in Your documents first.');
      if (!form.elements.confirm.checked) return fail(form.elements.confirm, 'Tick the box to confirm the details are correct.');
      return finish({ confirm: true });
    }
    if (id === 'sbd4') {
      const d = Object.fromEntries(new FormData(form));
      const anyYes = ['state', 'related', 'other'].some((k) => d[k] === 'yes');
      if (anyYes && !String(d.details || '').trim()) return fail(form.elements.details, 'You answered yes, so please give the details.');
      if (!form.elements.declare.checked) return fail(form.elements.declare, 'Tick the declaration to finish this form.');
      return finish({ state: d.state === 'yes' ? 'yes' : 'no', related: d.related === 'yes' ? 'yes' : 'no', other: d.other === 'yes' ? 'yes' : 'no', details: String(d.details || '').trim().slice(0, 2000), declare: true });
    }
    if (id === 'sbd61') {
      const g = readGoals();
      const max = SYSTEMS[g.system].goals;
      const rows = rowsOf();
      for (let n = 0; n < g.goals.length; n++) {
        const x = g.goals[n];
        if (!x.label && !x.points && !x.claim) continue;
        if (!x.label) return fail(rows[n].querySelector('[name=label]'), 'Every goal needs a description, or remove the row.');
        const pts = num(x.points);
        if (!(pts > 0) || pts > max) return fail(rows[n].querySelector('[name=points]'), `Points must be a number above 0 and at most ${max}.`);
      }
      const goals = g.goals.filter((x) => x.label).map((x) => ({ label: x.label.slice(0, 200), points: num(x.points), claim: x.claim }));
      const offered = goals.reduce((s, x) => s + x.points, 0);
      if (offered > max + 1e-9) return fail(null, `The goals add up to ${offered} points, but the ${g.system} system allows ${max}. Check the tender document.`);
      return finish({ system: g.system, goals });
    }
    if (id === 'price') {
      const rows = rowsOf();
      const items = readItems().items;
      const used = items.map((x, n) => ({ ...x, n })).filter((x) => x.d || x.q || x.p);
      if (!used.length) return fail(rows[0].querySelector('[name=d]'), 'Add at least one item with a quantity and unit price.');
      for (const x of used) {
        if (!x.d) return fail(rows[x.n].querySelector('[name=d]'), 'Every item needs a description, or remove the row.');
        if (!(num(x.q) > 0)) return fail(rows[x.n].querySelector('[name=q]'), 'Quantity must be a number above 0.');
        if (!(num(x.p) > 0)) return fail(rows[x.n].querySelector('[name=p]'), 'Every item needs a unit price above R 0. Use numbers only, like 12500.00.');
      }
      return finish({ items: used.map(({ d, q, p }) => ({ d: d.slice(0, 300), q, p })) });
    }
    return undefined;
  });
}

// ---------- printable bid pack ----------
function packHtml(bid) {
  const c = data.company; const t = bid.tender;
  const d4 = formData(bid, 'sbd4'); const g = goalState(bid); const rows = priceRows(bid);
  const ex = priceTotal(rows);
  const claimed = formDone(bid, 'sbd61') ? g.goals.filter((x) => x.claim) : [];
  return `<h1>Bid pack: ${esc(t.number)}</h1><p>${esc(t.title)}, ${esc(t.buyer)}. Closes ${fmtDate(t.closes)} at ${fmtTime(t.closes)}. Prepared with Bid Desk; check every figure against the official tender document before signing.</p>
    <h2>SBD 1 Invitation to bid</h2><p>${esc(c.name)}, registration ${esc(c.reg)}, CSD ${esc(c.csd)}, tax PIN ${esc(c.taxPin)}, B-BBEE ${esc(c.bbbee)}. Contact ${esc(c.contact)}, ${esc(c.phone)}, ${esc(c.email)}.</p>
    <h2>SBD 4 Bidder’s disclosure</h2><p>Employed by the state: ${esc(d4.state || 'no')}. Related to a person at the department: ${esc(d4.related || 'no')}. Linked to another bidder: ${esc(d4.other || 'no')}.${d4.details ? ' Details: ' + esc(d4.details) : ''}</p>
    <h2>SBD 6.1 Preference points claim</h2><p>Points system ${esc(g.system)}. ${claimed.length ? claimed.map((x) => `${esc(x.label)} (${esc(x.points)} points)`).join('; ') : 'No specific goals claimed'}.</p>
    <h2>SBD 3.1 Pricing schedule</h2><table><thead><tr><th>Item</th><th>Quantity</th><th>Unit price</th><th>Line total</th></tr></thead><tbody>${rows.map((i) => `<tr><td>${esc(i.d)}</td><td>${esc(i.q)}</td><td>${rand(num(i.p))}</td><td>${rand(num(i.q) * num(i.p))}</td></tr>`).join('')}</tbody></table>
    <p>Total excluding VAT ${rand(ex)}. VAT ${rand(ex * 0.15)}. Total including VAT ${rand(ex * 1.15)}.</p>
    <h2>Company documents attached</h2><p>${docTypes.map((d) => `${esc(d.name)}: ${esc(docStatus(d.id).text)}`).join('. ')}.</p>
    <p>Signature: ______________________ Date: ______________</p>`;
}

// ---------- account: export, import, delete ----------
function renderAccount() {
  paint(view, `
    <div class="screen-head"><div><h1>Your data</h1><p class="screen-head__sub">Bid Desk keeps your company details, document records and bids in this browser, on this device only, until Bid Desk accounts launch. Nobody else can see them, including Proaxis Solutions.</p></div></div>
    <div class="account">
      <section aria-labelledby="h-export">
        <h2 id="h-export">Keep a copy</h2>
        <p>Download everything as one file. Use it as a backup, or to move to another phone or computer.</p>
        <button class="btn" type="button" id="export">Download my data</button>
      </section>
      <section aria-labelledby="h-import">
        <h2 id="h-import">Bring data from another device</h2>
        <p>Choose a file you downloaded from Bid Desk. It replaces what is on this device now.</p>
        <label class="btn btn--quiet upload"><input type="file" accept="application/json,.json" id="import" class="upload__input"><span>Choose a Bid Desk file</span></label>
        <p class="help" id="import-help" aria-live="polite"></p>
      </section>
      <section aria-labelledby="h-clear">
        <h2 id="h-clear">Delete my data</h2>
        <p>Removes your company details, document records and bids from this browser. Download a copy first if you may need them.</p>
        <button class="btn btn--quiet" type="button" id="clear">Delete my data from this device</button>
        <div id="clear-confirm" hidden><p class="pencil">This cannot be undone.</p><button class="btn" type="button" id="clear-yes">Yes, delete everything</button> <button class="btn btn--text" type="button" id="clear-no">Keep my data</button></div>
      </section>
      <p class="note">Read the <a href="../privacy.html">privacy notice</a> and <a href="../terms.html">terms of use</a>.</p>
    </div>`);

  document.getElementById('export').addEventListener('click', async () => {
    const out = await api.exportAll();
    const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `bid-desk-${ymd(Date.now())}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Your data was downloaded.');
  });
  const imp = document.getElementById('import');
  imp.addEventListener('change', async () => {
    const f = imp.files && imp.files[0]; if (!f) return;
    const help = document.getElementById('import-help');
    try {
      data = await api.importAll(await f.text());
    } catch (e) {
      help.textContent = e instanceof ApiError ? e.message : 'That file could not be read.';
      imp.value = '';
      return;
    }
    setNav('account');
    help.textContent = '';
    toast(`Imported: ${plural(Object.keys(data.bids).length, 'bid')} and ${plural(Object.keys(data.docs).length, 'document record')}.`);
    imp.value = '';
  });
  const ask = document.getElementById('clear-confirm');
  document.getElementById('clear').addEventListener('click', () => { ask.hidden = false; document.getElementById('clear-no').focus(); });
  document.getElementById('clear-no').addEventListener('click', () => { ask.hidden = true; document.getElementById('clear').focus(); });
  document.getElementById('clear-yes').addEventListener('click', async () => {
    data = await api.clearAll();
    setNav('account');
    ask.hidden = true;
    toast('Your data was deleted from this device.');
  });
}

function notFound(msg, href = '', label = '') {
  paint(view, `<div class="empty"><h1>Not found</h1><p>${esc(msg)}</p>${href ? `<a class="btn" href="${esc(href)}">${esc(label)}</a>` : ''}<a class="btn btn--quiet" href="#tenders">Go to tenders</a></div>`);
}

window.addEventListener('error', (e) => { console.error(e.error || e.message); });
window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast('Something went wrong. Reload the page and try again.'); });

render.moved = false;
render();
