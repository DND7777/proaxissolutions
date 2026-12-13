// Bid Desk prototype. Runs fully in the browser; progress is kept in this browser's localStorage.
(() => {
  const { tenders, docTypes, forms, seed } = window.BD_DATA;
  const KEY = 'biddesk.demo.v1';
  const DAY = 86400000;
  const view = document.getElementById('view');
  const toastEl = document.getElementById('toast');
  const storeBanner = document.getElementById('store-error');

  // ---------- storage ----------
  let canStore = true;
  let state;
  const load = () => {
    try {
      const raw = localStorage.getItem(KEY);
      state = raw ? JSON.parse(raw) : seed();
      if (!state || state.version !== 1) state = seed();
    } catch (e) { canStore = false; state = seed(); }
  };
  const save = () => {
    if (!canStore) return;
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { canStore = false; storeBanner.hidden = false; }
  };
  load();
  if (!canStore) storeBanner.hidden = false;

  // ---------- helpers ----------
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const daysUntil = (iso) => Math.round((new Date(iso).setHours(0, 0, 0, 0) - startOfToday()) / DAY);
  const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' });
  const fmtShort = (iso) => new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
  const fmtSize = (b) => (b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');
  const rand = (n) => 'R ' + n.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const closesText = (iso) => {
    const d = daysUntil(iso);
    if (d < 0) return 'Closed';
    if (d === 0) return 'Closes today';
    if (d === 1) return 'Closes tomorrow';
    return `In ${d} days`;
  };
  const tenderById = (id) => tenders.find((t) => t.id === id);

  const docStatus = (id) => {
    const d = state.docs[id];
    const type = docTypes.find((t) => t.id === id);
    if (!d) return { key: 'missing', ready: false, text: 'Missing' };
    if (type.expires && !d.expires) return { key: 'nodate', ready: false, text: 'Add the date it is valid until' };
    if (type.expires && d.expires) {
      const left = daysUntil(d.expires);
      if (left < 0) return { key: 'expired', ready: false, text: `Expired on ${fmtDate(d.expires)}` };
      if (left <= 30) return { key: 'soon', ready: true, text: `Valid, expires in ${left} day${left === 1 ? '' : 's'}` };
      return { key: 'ok', ready: true, text: `Valid until ${fmtDate(d.expires)}` };
    }
    return { key: 'ok', ready: true, text: 'Uploaded' };
  };

  const bidProgress = (tid) => {
    const bid = state.bids[tid];
    const docsReady = docTypes.filter((t) => docStatus(t.id).ready).length;
    const formsReady = forms.filter((f) => bid && bid.forms[f.id] && bid.forms[f.id].done).length;
    const total = docTypes.length + forms.length;
    return { done: docsReady + formsReady, total, ready: docsReady + formsReady === total };
  };

  const statusWord = { preparing: 'Preparing', submitted: 'Submitted', won: 'Awarded', lost: 'Not awarded' };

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
    const [name, id] = path.split('/');
    return { name, id, q: new URLSearchParams(query) };
  };
  const setNav = (name) => {
    const map = { tender: 'tenders', bid: 'bids' };
    const cur = map[name] || name;
    document.querySelectorAll('.topbar__nav a').forEach((a) => {
      if (a.dataset.nav === cur) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const n = Object.keys(state.bids).length;
    document.getElementById('bid-count').textContent = n ? `(${n})` : '';
  };
  let firstTenderLoad = true;
  const render = () => {
    const r = parse();
    setNav(r.name);
    const routes = { tenders: renderTenders, tender: renderTender, documents: renderDocuments, bids: renderBids, bid: renderBid };
    (routes[r.name] || renderTenders)(r);
    const h1 = view.querySelector('h1');
    if (h1 && render.moved) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
    render.moved = true;
    window.scrollTo(0, 0);
  };
  window.addEventListener('hashchange', render);

  // ---------- tenders ----------
  function renderTenders(r) {
    const province = r.q.get('province') || '';
    const category = r.q.get('category') || '';
    const within = r.q.get('within') || '';
    const term = (r.q.get('q') || '').trim();
    const provinces = [...new Set(tenders.map((t) => t.province))].sort();
    const categories = [...new Set(tenders.map((t) => t.category))].sort();
    const opt = (v, cur, label) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label || v)}</option>`;

    view.innerHTML = `
      <div class="screen-head">
        <div>
          <h1>Tenders that fit</h1>
          <p class="screen-head__sub">Matched to ${esc(state.company.name)}: IT equipment, software and web, IT support.</p>
        </div>
      </div>
      <form class="filters" id="filters" role="search" aria-label="Filter tenders">
        <div class="field"><label for="f-q">Search</label><input id="f-q" name="q" type="search" value="${esc(term)}" placeholder="Department or item" autocomplete="off"></div>
        <div class="field"><label for="f-province">Province</label><select id="f-province" name="province">${opt('', province, 'All provinces')}${provinces.map((p) => opt(p, province)).join('')}</select></div>
        <div class="field"><label for="f-category">Category</label><select id="f-category" name="category">${opt('', category, 'All categories')}${categories.map((c) => opt(c, category)).join('')}</select></div>
        <div class="field"><label for="f-within">Closing</label><select id="f-within" name="within">${opt('', within, 'Any date')}${opt('7', within, 'Within 7 days')}${opt('14', within, 'Within 14 days')}${opt('30', within, 'Within 30 days')}</select></div>
      </form>
      <div id="tender-results" aria-live="polite"></div>`;

    const form = document.getElementById('filters');
    const apply = () => {
      const p = new URLSearchParams();
      new FormData(form).forEach((v, k) => { if (String(v).trim()) p.set(k, String(v).trim()); });
      const qs = p.toString();
      history.replaceState(null, '', '#tenders' + (qs ? '?' + qs : ''));
      drawResults();
    };
    form.addEventListener('change', apply);
    let t; form.querySelector('#f-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(apply, 250); });
    form.addEventListener('submit', (e) => { e.preventDefault(); apply(); });

    const out = document.getElementById('tender-results');
    const drawResults = () => {
      const q = parse().q;
      const pv = q.get('province') || '', ct = q.get('category') || '', wi = Number(q.get('within') || 0), tm = (q.get('q') || '').toLowerCase();
      const list = tenders
        .filter((x) => daysUntil(x.closes) >= 0)
        .filter((x) => !pv || x.province === pv)
        .filter((x) => !ct || x.category === ct)
        .filter((x) => !wi || daysUntil(x.closes) <= wi)
        .filter((x) => !tm || (x.title + ' ' + x.dept + ' ' + x.number).toLowerCase().includes(tm))
        .sort((a, b) => new Date(a.closes) - new Date(b.closes));
      if (!list.length) {
        out.innerHTML = `<div class="empty"><h2>No tenders match these filters</h2><p>Try a wider closing date or another province.</p><a class="btn btn--quiet" href="#tenders">Clear the filters</a></div>`;
        return;
      }
      out.innerHTML = `
        <p class="count">${list.length} tender${list.length === 1 ? '' : 's'}, soonest closing first. All are sample tenders for this demo.</p>
        <table class="register">
          <thead><tr><th scope="col">Tender</th><th scope="col">Province</th><th scope="col">Closes</th><th scope="col">Why it fits</th><th scope="col"><span class="visually-hidden">Action</span></th></tr></thead>
          <tbody>${list.map((x) => {
            const bid = state.bids[x.id];
            const d = daysUntil(x.closes);
            return `<tr>
              <td data-label="Tender"><span class="num mono">${esc(x.number)}</span><a class="row-title" href="#tender/${x.id}">${esc(x.title)}</a><span class="sub">${esc(x.dept)}</span></td>
              <td data-label="Province">${esc(x.province)}</td>
              <td data-label="Closes"><span class="num">${fmtShort(x.closes)}</span><span class="sub${d <= 5 ? ' pencil' : ''}">${closesText(x.closes)}</span></td>
              <td data-label="Why it fits">${esc(x.fit)}</td>
              <td class="act">${bid ? `<a class="btn btn--quiet btn--s" href="#bid/${x.id}">Continue bid</a>` : `<a class="btn btn--quiet btn--s" href="#tender/${x.id}">View tender</a>`}</td>
            </tr>`;
          }).join('')}</tbody>
        </table>`;
    };

    if (firstTenderLoad) {
      firstTenderLoad = false;
      out.setAttribute('aria-busy', 'true');
      out.innerHTML = `<p class="count">Finding tenders…</p><div class="skeleton" aria-hidden="true">${'<div class="skeleton__row"><span></span><span></span><span></span></div>'.repeat(5)}</div>`;
      setTimeout(() => { out.removeAttribute('aria-busy'); drawResults(); }, 450);
    } else drawResults();
  }

  // ---------- one tender ----------
  function renderTender(r) {
    const t = tenderById(r.id);
    if (!t) return notFound('That tender is not in this demo.');
    const bid = state.bids[t.id];
    const docRows = docTypes.map((d) => { const s = docStatus(d.id); return `<li class="check ${s.ready ? 'is-ok' : 'is-todo'}"><span class="check__mark" aria-hidden="true"></span><span>${esc(d.name)}</span><span class="check__state${s.ready ? '' : ' pencil'}">${s.ready ? 'In your documents' : esc(s.text)}</span></li>`; }).join('');
    view.innerHTML = `
      <p class="crumb"><a href="#tenders">Back to tenders</a></p>
      <div class="screen-head">
        <div><p class="num mono">${esc(t.number)} (sample)</p><h1>${esc(t.title)}</h1></div>
        <div class="screen-head__act">${bid ? `<a class="btn" href="#bid/${t.id}">Continue this bid</a>` : `<button class="btn" type="button" id="start-bid">Start this bid</button>`}</div>
      </div>
      <div class="two">
        <section aria-labelledby="h-facts">
          <h2 id="h-facts">The tender</h2>
          <dl class="titleblock">
            <div><dt>Department</dt><dd>${esc(t.dept)}</dd></div>
            <div><dt>Province</dt><dd>${esc(t.province)}</dd></div>
            <div><dt>Closes</dt><dd>${fmtDate(t.closes)}, 11:00 <span class="sub${daysUntil(t.closes) <= 5 ? ' pencil' : ''}">${closesText(t.closes)}</span></dd></div>
            <div><dt>Briefing session</dt><dd>${esc(t.briefing)}</dd></div>
            <div><dt>Estimated value</dt><dd>${esc(t.value)}</dd></div>
            <div><dt>Points system</dt><dd>${esc(t.system)}: price ${t.system.split('/')[0]}, specific goals ${t.system.split('/')[1]}</dd></div>
          </dl>
          <h3 class="block-head">What they are buying</h3>
          <table class="register register--plain"><thead><tr><th scope="col">Item</th><th scope="col" class="r">Quantity</th></tr></thead>
            <tbody>${t.items.map((i) => `<tr><td>${esc(i.d)}</td><td class="r num">${i.q.toLocaleString('en-ZA')}</td></tr>`).join('')}</tbody></table>
        </section>
        <section aria-labelledby="h-need">
          <h2 id="h-need">What you need to send</h2>
          <h3 class="block-head">Company documents</h3>
          <ul class="checks">${docRows}</ul>
          <p class="note"><a href="#documents">Go to your documents</a> to add or replace one.</p>
          <h3 class="block-head">Forms Bid Desk fills in with you</h3>
          <ul class="checks">${forms.map((f) => `<li class="check is-todo"><span class="check__mark" aria-hidden="true"></span><span><span class="mono">${f.name}</span> ${esc(f.title)}</span><span class="check__state">${bid && bid.forms[f.id] && bid.forms[f.id].done ? 'Done' : 'To fill in'}</span></li>`).join('')}</ul>
        </section>
      </div>`;
    const btn = document.getElementById('start-bid');
    if (btn) btn.addEventListener('click', () => {
      state.bids[t.id] = { created: new Date().toISOString(), status: 'preparing', forms: {} };
      save();
      toast('Bid started. Your company details are already filled in where they can be.');
      location.hash = '#bid/' + t.id;
    });
  }

  // ---------- documents ----------
  function renderDocuments() {
    const c = state.company;
    const field = (id, label, val, attrs = '') => `<div class="cell${id === 'address' ? ' cell--wide' : ''}"><label for="c-${id}">${label}</label><input id="c-${id}" name="${id}" value="${esc(val)}" ${attrs}></div>`;
    view.innerHTML = `
      <div class="screen-head">
        <div><h1>Your documents</h1><p class="screen-head__sub">Upload each one once. Bid Desk adds them to every bid and warns you before they expire.</p></div>
      </div>
      <p class="tip">Only have a paper copy? Use <strong>Upload or take a photo</strong> on your phone and photograph the page in good light. Photos are accepted.</p>
      <table class="register docs">
        <thead><tr><th scope="col">Document</th><th scope="col">Status</th><th scope="col">Valid until</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
        <tbody>${docTypes.map((d) => {
          const doc = state.docs[d.id]; const s = docStatus(d.id);
          return `<tr data-doc="${d.id}">
            <td data-label="Document"><span class="row-title">${esc(d.name)}</span><span class="sub">${esc(d.help)}</span>${doc ? `<span class="sub file">${esc(doc.file)}, ${fmtSize(doc.size)}${doc.sample ? ' (sample file)' : ''}</span>` : ''}</td>
            <td data-label="Status"><span class="state state--${s.key}">${esc(s.text)}</span></td>
            <td data-label="Valid until">${d.expires ? (doc ? `<label class="visually-hidden" for="exp-${d.id}">${esc(d.name)} valid until</label><input class="date" type="date" id="exp-${d.id}" data-exp="${d.id}" value="${esc(doc.expires || '')}">` : '<span class="sub">After upload</span>') : '<span class="sub">Does not expire</span>'}</td>
            <td class="act">
              <label class="btn ${doc ? 'btn--quiet' : ''} btn--s upload"><input type="file" accept="application/pdf,image/*" data-upload="${d.id}" class="upload__input"><span>${doc ? 'Replace' : 'Upload or take a photo'}</span></label>
              ${doc ? `<button type="button" class="btn btn--text btn--s" data-remove="${d.id}">Remove</button>` : ''}
            </td></tr>`;
        }).join('')}</tbody>
      </table>
      <section class="company" aria-labelledby="h-company">
        <h2 id="h-company">Company details</h2>
        <p class="screen-head__sub">These go onto your SBD forms, so you only type them once.</p>
        <form id="company" class="block" novalidate>
          ${field('name', 'Registered company name', c.name, 'autocomplete="organization" required')}
          ${field('reg', 'CIPC registration number', c.reg, 'required')}
          ${field('csd', 'CSD supplier number', c.csd, 'required pattern="MAAA[0-9]{7}" aria-describedby="csd-help"')}
          ${field('taxPin', 'Tax compliance PIN', c.taxPin, 'required')}
          ${field('bbbee', 'B-BBEE status', c.bbbee)}
          ${field('contact', 'Contact person', c.contact, 'autocomplete="name" required')}
          ${field('phone', 'Phone', c.phone, 'type="tel" autocomplete="tel" inputmode="tel" required')}
          ${field('email', 'Email', c.email, 'type="email" autocomplete="email" required')}
          ${field('address', 'Business address', c.address, 'autocomplete="street-address"')}
          <div class="block__foot"><p id="csd-help" class="help" aria-live="polite">CSD numbers look like MAAA followed by 7 digits.</p><button class="btn" type="submit">Save company details</button></div>
        </form>
      </section>`;

    view.querySelectorAll('[data-upload]').forEach((inp) => inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const id = inp.dataset.upload; const label = inp.closest('label');
      if (f.size > 20e6) { toast('That file is over 20 MB. Take the photo again at a lower size, or save it as a PDF.'); return; }
      label.setAttribute('aria-busy', 'true'); label.querySelector('span').textContent = 'Saving…';
      setTimeout(() => {
        const prev = state.docs[id];
        state.docs[id] = { file: f.name, size: f.size, uploaded: new Date().toISOString(), expires: prev ? prev.expires : '' };
        save();
        const type = docTypes.find((t) => t.id === id);
        renderDocuments();
        toast(type.expires ? `${type.name} saved. Now add the date it is valid until.` : `${type.name} saved.`);
        const exp = document.getElementById('exp-' + id); if (exp) exp.focus();
      }, 600);
    }));
    view.querySelectorAll('[data-exp]').forEach((inp) => inp.addEventListener('change', () => {
      state.docs[inp.dataset.exp].expires = inp.value; save();
      const row = inp.closest('tr'); const s = docStatus(inp.dataset.exp);
      row.querySelector('.state').className = 'state state--' + s.key; row.querySelector('.state').textContent = s.text;
      toast('Date saved.');
    }));
    view.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.remove; const prev = state.docs[id];
      delete state.docs[id]; save(); renderDocuments();
      toast(`${docTypes.find((t) => t.id === id).name} removed.`, () => { state.docs[id] = prev; save(); renderDocuments(); });
    }));
    const cf = document.getElementById('company');
    cf.addEventListener('submit', (e) => {
      e.preventDefault();
      const bad = [...cf.elements].find((el) => el.tagName === 'INPUT' && !el.checkValidity());
      cf.querySelectorAll('input').forEach((el) => el.toggleAttribute('aria-invalid', !el.checkValidity()));
      if (bad) {
        document.getElementById('csd-help').textContent = bad.name === 'csd' ? 'That CSD number looks wrong. It is MAAA followed by 7 digits, for example MAAA0000000.' : `Please fill in “${bad.labels[0].textContent}”.`;
        bad.focus(); return;
      }
      new FormData(cf).forEach((v, k) => { state.company[k] = String(v).trim(); });
      save(); document.getElementById('csd-help').textContent = 'CSD numbers look like MAAA followed by 7 digits.';
      toast('Company details saved. New forms will use them.');
    });
  }

  // ---------- my bids ----------
  function renderBids() {
    const ids = Object.keys(state.bids).filter(tenderById);
    view.innerHTML = `
      <div class="screen-head"><div><h1>My bids</h1><p class="screen-head__sub">Every bid you have started, with what is still missing.</p></div></div>
      ${!ids.length ? `<div class="empty"><h2>No bids yet</h2><p>Start a bid from any tender and it will be kept here.</p><a class="btn" href="#tenders">See matching tenders</a></div>` : `
      <table class="register">
        <thead><tr><th scope="col">Tender</th><th scope="col">Closes</th><th scope="col">Ready</th><th scope="col">Status</th><th scope="col"><span class="visually-hidden">Action</span></th></tr></thead>
        <tbody>${ids.sort((a, b) => new Date(tenderById(a).closes) - new Date(tenderById(b).closes)).map((id) => {
          const t = tenderById(id); const p = bidProgress(id); const b = state.bids[id];
          return `<tr>
            <td data-label="Tender"><span class="num mono">${esc(t.number)}</span><a class="row-title" href="#bid/${id}">${esc(t.title)}</a><span class="sub">${esc(t.dept)}</span></td>
            <td data-label="Closes"><span class="num">${fmtShort(t.closes)}</span><span class="sub${daysUntil(t.closes) <= 5 ? ' pencil' : ''}">${closesText(t.closes)}</span></td>
            <td data-label="Ready"><span class="num">${p.done} of ${p.total}</span><span class="meter" aria-hidden="true"><span style="transform: scaleX(${p.done / p.total})"></span></span></td>
            <td data-label="Status">${statusWord[b.status]}</td>
            <td class="act"><a class="btn btn--quiet btn--s" href="#bid/${id}">Open</a></td></tr>`;
        }).join('')}</tbody>
      </table>`}`;
  }

  // ---------- one bid ----------
  let openForm = null;
  function renderBid(r) {
    const t = tenderById(r.id);
    if (!t) return notFound('That bid is not in this demo.');
    const bid = state.bids[t.id];
    if (!bid) { location.replace('#tender/' + t.id); return; }
    const p = bidProgress(t.id);
    const docsLeft = docTypes.filter((d) => !docStatus(d.id).ready);

    const formRow = (f) => {
      const done = bid.forms[f.id] && bid.forms[f.id].done;
      const isOpen = openForm === f.id;
      return `<li class="check ${done ? 'is-ok' : 'is-todo'}" data-form-row="${f.id}">
        <span class="check__mark" aria-hidden="true"></span>
        <span><span class="mono">${f.name}</span> <strong>${esc(f.title)}</strong><span class="sub">${esc(f.help)}</span></span>
        <span class="check__act"><span class="check__state">${done ? 'Done' : 'To fill in'}</span>
          <button type="button" class="btn btn--quiet btn--s" data-open="${f.id}" aria-expanded="${isOpen}" aria-controls="panel-${f.id}"${bid.status !== 'preparing' ? ' disabled' : ''}>${isOpen ? 'Close' : done ? 'Check or change' : 'Fill in'}</button></span>
        <div class="panel" id="panel-${f.id}"${isOpen ? '' : ' hidden'}>${isOpen ? formBody(f.id, t, bid) : ''}</div>
      </li>`;
    };

    view.innerHTML = `
      <p class="crumb"><a href="#bids">Back to my bids</a></p>
      <div class="screen-head">
        <div><p class="num mono">${esc(t.number)} (sample)</p><h1>${esc(t.title)}</h1>
          <p class="screen-head__sub">Closes ${fmtDate(t.closes)} at 11:00. <span class="${daysUntil(t.closes) <= 5 ? 'pencil' : ''}">${closesText(t.closes)}.</span></p></div>
      </div>
      <div class="progress" role="group" aria-label="Bid progress">
        <p class="progress__fig"><span class="num">${p.done}</span> of <span class="num">${p.total}</span> ready</p>
        <div class="dimline" aria-hidden="true"><span style="transform: scaleX(${p.done / p.total})"></span></div>
        <p class="progress__state">${bid.status === 'preparing' ? (p.ready ? 'Everything is ready. Print the bid pack, sign it and hand it in.' : `Still to do: ${p.total - p.done} item${p.total - p.done === 1 ? '' : 's'}.`) : `Status: ${statusWord[bid.status]}${bid.submitted ? `, handed in on ${fmtDate(bid.submitted)}` : ''}.`}</p>
      </div>
      <div class="two two--bid">
        <section aria-labelledby="h-forms">
          <h2 id="h-forms">Forms</h2>
          <ul class="checks checks--forms">${forms.map(formRow).join('')}</ul>
        </section>
        <section aria-labelledby="h-docs">
          <h2 id="h-docs">Company documents</h2>
          <ul class="checks">${docTypes.map((d) => { const s = docStatus(d.id); return `<li class="check ${s.ready ? 'is-ok' : 'is-todo'}"><span class="check__mark" aria-hidden="true"></span><span>${esc(d.name)}</span><span class="check__state${s.ready ? '' : ' pencil'}">${esc(s.text)}</span></li>`; }).join('')}</ul>
          ${docsLeft.length ? `<a class="btn btn--quiet" href="#documents">Fix ${docsLeft.length} document${docsLeft.length === 1 ? '' : 's'}</a>` : '<p class="note">All company documents are in order.</p>'}
        </section>
      </div>
      <div class="finish">
        ${bid.status === 'preparing' ? `
          <button class="btn" type="button" id="submit-bid"${p.ready ? '' : ' disabled aria-describedby="submit-why"'}>Mark as handed in</button>
          <button class="btn btn--quiet" type="button" id="print-bid">Print bid pack</button>
          ${p.ready ? '' : '<p id="submit-why" class="help">Finish every item above first.</p>'}` : `
          <p class="finish__q">Did you hear back?</p>
          <button class="btn btn--quiet" type="button" data-outcome="won"${bid.status === 'won' ? ' aria-pressed="true"' : ''}>We were awarded it</button>
          <button class="btn btn--quiet" type="button" data-outcome="lost"${bid.status === 'lost' ? ' aria-pressed="true"' : ''}>Not awarded</button>
          <button class="btn btn--text" type="button" id="reopen">Reopen to make changes</button>
          <button class="btn btn--quiet" type="button" id="print-bid">Print bid pack</button>`}
      </div>
      <section class="pack" aria-hidden="true">${packHtml(t, bid)}</section>`;

    view.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => {
      openForm = openForm === b.dataset.open ? null : b.dataset.open;
      renderBid(r);
      const panel = document.getElementById('panel-' + b.dataset.open);
      if (openForm && panel) { const first = panel.querySelector('input, select, textarea'); if (first) first.focus(); }
      else document.querySelector(`[data-open="${b.dataset.open}"]`).focus();
    }));
    const panelForm = view.querySelector('.panel:not([hidden]) form');
    if (panelForm) wireForm(panelForm, t, bid, r);

    const sb = document.getElementById('submit-bid');
    if (sb) sb.addEventListener('click', () => {
      bid.status = 'submitted'; bid.submitted = new Date().toISOString(); openForm = null; save(); renderBid(r);
      toast('Marked as handed in. Bid Desk will ask about the outcome.', () => { bid.status = 'preparing'; delete bid.submitted; save(); renderBid(r); });
    });
    view.querySelectorAll('[data-outcome]').forEach((b) => b.addEventListener('click', () => {
      bid.status = b.dataset.outcome; save(); renderBid(r); toast(`Recorded: ${statusWord[bid.status].toLowerCase()}.`);
    }));
    const ro = document.getElementById('reopen');
    if (ro) ro.addEventListener('click', () => { bid.status = 'preparing'; delete bid.submitted; save(); renderBid(r); toast('Bid reopened.'); });
    const pb = document.getElementById('print-bid');
    if (pb) pb.addEventListener('click', () => window.print());
  }

  // ---------- the four forms ----------
  function formBody(id, t, bid) {
    const c = state.company; const data = (bid.forms[id] && bid.forms[id].data) || {};
    const ro = (label, val) => `<div class="cell cell--ro"><span class="cell__label">${label}</span><span>${esc(val) || '<span class="pencil">Missing: add it in your documents</span>'}</span></div>`;
    const yn = (name, q) => `<fieldset class="yn"><legend>${q}</legend>
        <input type="radio" id="${name}-n" name="${name}" value="no"${data[name] !== 'yes' ? ' checked' : ''}><label for="${name}-n">No</label>
        <input type="radio" id="${name}-y" name="${name}" value="yes"${data[name] === 'yes' ? ' checked' : ''}><label for="${name}-y">Yes</label></fieldset>`;
    const foot = (label) => `<div class="block__foot"><p class="help" aria-live="polite"></p><button class="btn" type="submit">${label}</button></div>`;

    if (id === 'sbd1') return `<form class="block" data-form="sbd1" novalidate>
        <p class="block__intro">Filled in from your company details. Check them, then confirm.</p>
        ${ro('Bidder', c.name)}${ro('Registration number', c.reg)}${ro('CSD supplier number', c.csd)}${ro('Tax compliance PIN', c.taxPin)}${ro('B-BBEE status', c.bbbee)}${ro('Contact person', c.contact)}${ro('Phone', c.phone)}${ro('Email', c.email)}
        <div class="cell cell--wide"><label class="tick"><input type="checkbox" name="confirm" required${data.confirm ? ' checked' : ''}> These details are correct for bid ${esc(t.number)}</label></div>
        ${foot('Confirm SBD 1')}</form>`;
    if (id === 'sbd4') return `<form class="block" data-form="sbd4" novalidate>
        <p class="block__intro">Answer for the business, its directors and shareholders.</p>
        ${yn('state', 'Is anyone in the business employed by the state?')}
        ${yn('related', `Is anyone related to a person at ${esc(t.dept)} who could influence this bid?`)}
        ${yn('other', 'Is anyone linked to another business bidding for this tender?')}
        <div class="cell cell--wide"><label for="sbd4-details">If you answered yes, give the details</label><textarea id="sbd4-details" name="details" rows="3">${esc(data.details || '')}</textarea></div>
        <div class="cell cell--wide"><label class="tick"><input type="checkbox" name="declare" required${data.declare ? ' checked' : ''}> I declare these answers are true and complete</label></div>
        ${foot('Save SBD 4')}</form>`;
    if (id === 'sbd61') {
      const claimed = data.goals || [];
      const total = t.goals.filter((g) => claimed.includes(g.id)).reduce((s, g) => s + g.points, 0);
      return `<form class="block" data-form="sbd61" novalidate>
        <p class="block__intro">This tender uses the ${t.system} system: ${t.system.split('/')[0]} points for price, ${t.system.split('/')[1]} for specific goals. Tick only goals you can prove; your CSD report is used to check them.</p>
        <fieldset class="goals cell--wide"><legend>Specific goals in this tender</legend>
          ${t.goals.map((g) => `<label class="goal"><input type="checkbox" name="goals" value="${g.id}"${claimed.includes(g.id) ? ' checked' : ''}><span>${esc(g.label)}</span><span class="num">${g.points} points</span></label>`).join('')}
        </fieldset>
        <div class="cell cell--wide total"><span class="cell__label">Points claimed</span><output class="num" name="total">${total} of ${t.system.split('/')[1]}</output></div>
        ${foot('Save SBD 6.1')}</form>`;
    }
    if (id === 'price') {
      const prices = data.prices || {};
      return `<form class="block" data-form="price" novalidate>
        <p class="block__intro">Enter your unit price for each item, excluding VAT. Totals add up as you type.</p>
        <table class="register register--plain cell--wide pricing">
          <thead><tr><th scope="col">Item</th><th scope="col" class="r">Quantity</th><th scope="col" class="r">Unit price (R)</th><th scope="col" class="r">Line total</th></tr></thead>
          <tbody>${t.items.map((i, n) => `<tr><td>${esc(i.d)}</td><td class="r num">${i.q.toLocaleString('en-ZA')}</td>
            <td class="r"><label class="visually-hidden" for="p-${n}">Unit price for ${esc(i.d)}</label><input class="money num" id="p-${n}" name="p${n}" inputmode="decimal" value="${esc(prices['p' + n] || '')}" required></td>
            <td class="r num" data-line="${n}"></td></tr>`).join('')}</tbody>
          <tfoot>
            <tr><th scope="row" colspan="3" class="r">Total excluding VAT</th><td class="r num" data-sum="ex"></td></tr>
            <tr><th scope="row" colspan="3" class="r">VAT at 15%</th><td class="r num" data-sum="vat"></td></tr>
            <tr class="grand"><th scope="row" colspan="3" class="r">Total including VAT</th><td class="r num" data-sum="inc"></td></tr>
          </tfoot>
        </table>
        ${foot('Save pricing schedule')}</form>`;
    }
    return '';
  }

  function wireForm(form, t, bid, r) {
    const id = form.dataset.form; const help = form.querySelector('.help');
    const finish = (data) => {
      bid.forms[id] = { done: true, data }; openForm = null; save(); renderBid(r);
      const name = forms.find((f) => f.id === id).name;
      toast(`${name} saved.`);
      const btn = document.querySelector(`[data-open="${id}"]`); if (btn) btn.focus();
    };
    if (id === 'sbd61') {
      const out = form.querySelector('output');
      form.addEventListener('change', () => {
        const ch = [...form.querySelectorAll('input[name=goals]:checked')].map((i) => i.value);
        out.textContent = `${t.goals.filter((g) => ch.includes(g.id)).reduce((s, g) => s + g.points, 0)} of ${t.system.split('/')[1]}`;
      });
    }
    if (id === 'price') {
      const calc = () => {
        let ex = 0;
        t.items.forEach((i, n) => {
          const v = parseFloat(String(form.elements['p' + n].value).replace(/\s/g, '').replace(',', '.'));
          const line = isFinite(v) ? v * i.q : 0; ex += line;
          form.querySelector(`[data-line="${n}"]`).textContent = isFinite(v) ? rand(line) : '';
        });
        form.querySelector('[data-sum="ex"]').textContent = rand(ex);
        form.querySelector('[data-sum="vat"]').textContent = rand(ex * 0.15);
        form.querySelector('[data-sum="inc"]').textContent = rand(ex * 1.15);
      };
      form.addEventListener('input', calc); calc();
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (id === 'sbd1') {
        const c = state.company; const miss = ['name', 'reg', 'csd', 'taxPin', 'contact', 'phone', 'email'].filter((k) => !c[k]);
        if (miss.length) { help.textContent = 'Some company details are missing. Add them in Your documents first.'; return; }
        if (!form.elements.confirm.checked) { help.textContent = 'Tick the box to confirm the details are correct.'; form.elements.confirm.focus(); return; }
        return finish({ confirm: true });
      }
      if (id === 'sbd4') {
        const d = Object.fromEntries(new FormData(form));
        const anyYes = ['state', 'related', 'other'].some((k) => d[k] === 'yes');
        if (anyYes && !String(d.details || '').trim()) { help.textContent = 'You answered yes, so please give the details.'; form.elements.details.focus(); return; }
        if (!form.elements.declare.checked) { help.textContent = 'Tick the declaration to finish this form.'; form.elements.declare.focus(); return; }
        return finish({ ...d, declare: true });
      }
      if (id === 'sbd61') {
        return finish({ goals: [...form.querySelectorAll('input[name=goals]:checked')].map((i) => i.value) });
      }
      if (id === 'price') {
        const bad = t.items.map((i, n) => form.elements['p' + n]).find((el) => !(parseFloat(el.value.replace(/\s/g, '').replace(',', '.')) > 0));
        form.querySelectorAll('.money').forEach((el) => el.toggleAttribute('aria-invalid', el === bad));
        if (bad) { help.textContent = 'Every item needs a unit price above R 0. Use numbers only, like 12500.00.'; bad.focus(); return; }
        const prices = {}; t.items.forEach((i, n) => { prices['p' + n] = form.elements['p' + n].value.trim(); });
        return finish({ prices });
      }
    });
  }

  // ---------- printable bid pack ----------
  function packHtml(t, bid) {
    const c = state.company; const d4 = (bid.forms.sbd4 && bid.forms.sbd4.data) || {}; const d61 = (bid.forms.sbd61 && bid.forms.sbd61.data) || {}; const pr = (bid.forms.price && bid.forms.price.data && bid.forms.price.data.prices) || {};
    let ex = 0; const rows = t.items.map((i, n) => { const v = parseFloat(String(pr['p' + n] || '').replace(',', '.')) || 0; ex += v * i.q; return `<tr><td>${esc(i.d)}</td><td>${i.q}</td><td>${rand(v)}</td><td>${rand(v * i.q)}</td></tr>`; }).join('');
    const goals = t.goals.filter((g) => (d61.goals || []).includes(g.id));
    return `<h1>Bid pack: ${esc(t.number)}</h1><p>${esc(t.title)}, ${esc(t.dept)}. Closes ${fmtDate(t.closes)} at 11:00. Sample prepared with the Bid Desk demo.</p>
      <h2>SBD 1 Invitation to bid</h2><p>${esc(c.name)}, registration ${esc(c.reg)}, CSD ${esc(c.csd)}, tax PIN ${esc(c.taxPin)}, B-BBEE ${esc(c.bbbee)}. Contact ${esc(c.contact)}, ${esc(c.phone)}, ${esc(c.email)}.</p>
      <h2>SBD 4 Bidder’s disclosure</h2><p>Employed by the state: ${d4.state || 'no'}. Related to a person at the department: ${d4.related || 'no'}. Linked to another bidder: ${d4.other || 'no'}.${d4.details ? ' Details: ' + esc(d4.details) : ''}</p>
      <h2>SBD 6.1 Preference points claim</h2><p>${goals.length ? goals.map((g) => `${esc(g.label)} (${g.points} points)`).join('; ') : 'No specific goals claimed'}.</p>
      <h2>SBD 3.1 Pricing schedule</h2><table><thead><tr><th>Item</th><th>Quantity</th><th>Unit price</th><th>Line total</th></tr></thead><tbody>${rows}</tbody></table>
      <p>Total excluding VAT ${rand(ex)}. VAT ${rand(ex * 0.15)}. Total including VAT ${rand(ex * 1.15)}.</p>
      <h2>Company documents attached</h2><p>${docTypes.map((d) => `${esc(d.name)}: ${esc(docStatus(d.id).text)}`).join('. ')}.</p>
      <p>Signature: ______________________ Date: ______________</p>`;
  }

  function notFound(msg) {
    view.innerHTML = `<div class="empty"><h1>Not found</h1><p>${esc(msg)}</p><a class="btn" href="#tenders">Go to tenders</a></div>`;
  }

  // ---------- reset ----------
  document.getElementById('reset').addEventListener('click', () => {
    const prev = JSON.stringify(state);
    state = seed(); openForm = null; firstTenderLoad = true; save(); render();
    toast('Demo reset to its starting sample data.', () => { state = JSON.parse(prev); save(); render(); });
  });

  render.moved = false;
  render();
})();
