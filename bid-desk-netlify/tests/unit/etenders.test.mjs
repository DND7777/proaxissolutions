import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  sastIso, sastDate, addDays, mapRelease, mergeReleases, prune, fetchWindow, runSync, parseQuery, queryTenders,
} from '../../netlify/lib/etenders.mjs';
import { groupFor, GROUP_IDS } from '../../public/app/shared.js';

const fx = JSON.parse(readFileSync(new URL('../fixtures/releases.json', import.meta.url), 'utf8'));
const NOW = Date.parse(fx.now);

test('closing times labelled Z are read as South African time', () => {
  assert.equal(sastIso('2026-09-12T11:00:00Z'), '2026-09-12T09:00:00.000Z');
  assert.equal(sastIso('2026-09-12T11:00:00'), '2026-09-12T09:00:00.000Z');
  assert.equal(sastIso('2026-09-12T11:00:00+01:00'), '2026-09-12T10:00:00.000Z');
  assert.equal(sastIso('not a date'), null);
  assert.equal(sastIso(undefined), null);
});

test('date helpers use the South African calendar day', () => {
  assert.equal(sastDate(Date.parse('2026-09-01T23:30:00Z')), '2026-09-02');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
});

test('every fixture category maps to a known group', () => {
  for (const r of fx.releases) assert.ok(GROUP_IDS.includes(groupFor(r.tender.category)));
  assert.equal(groupFor('Insurance, reinsurance and pension funding, except compulsory social security'), 'professional');
  assert.equal(groupFor(''), 'other');
});

test('mapRelease builds a clean record and drops unsafe or placeholder values', () => {
  const r = structuredClone(fx.releases[0]);
  r.tender.contactPerson.telephoneNumber = '000-000-0000';
  r.tender.documents = [{ title: 'Spec', url: 'https://www.etenders.gov.za/home/Download?blobName=a.pdf' }, { title: 'Bad', url: 'javascript:alert(1)' }];
  r.tender.specialConditions = 'N/A';
  const m = mapRelease(r);
  assert.equal(m.id, r.ocid);
  assert.equal(m.number, r.tender.title);
  assert.ok(m.title.length <= 200);
  assert.equal(m.contact.phone, '');
  assert.equal(m.conditions, '');
  assert.deepEqual(m.docs.map((d) => d.title), ['Spec']);
  assert.ok(Date.parse(m.closes));
  assert.equal(mapRelease({ ocid: 'x' }), null);
  assert.equal(mapRelease({ ocid: 'x', tender: { tenderPeriod: {} } }), null);
});

test('mergeReleases keeps active tenders, removes cancelled/complete, and ignores older releases', () => {
  const map = {};
  mergeReleases(map, fx.releases);
  const active = fx.releases.filter((r) => r.tender.status === 'active').length;
  assert.equal(Object.keys(map).length, active);

  const one = fx.releases.find((r) => r.tender.status === 'active');
  const older = structuredClone(one); older.date = '2000-01-01T00:00:00Z'; older.tender.description = 'OLD';
  mergeReleases(map, [older]);
  assert.notEqual(map[one.ocid].description, 'OLD');

  const cancel = structuredClone(one); cancel.date = '2099-01-01T00:00:00Z'; cancel.tender.status = 'cancelled';
  mergeReleases(map, [cancel]);
  assert.equal(map[one.ocid], undefined);
});

test('prune removes tenders that have closed', () => {
  const map = { a: { closes: '2026-08-31T09:00:00.000Z' }, b: { closes: '2026-09-30T09:00:00.000Z' } };
  assert.equal(prune(map, NOW), 1);
  assert.deepEqual(Object.keys(map), ['b']);
});

// A fake eTenders API: two pages per window, links.next like the real package.
const fakeApi = (releases, { failAt } = {}) => {
  const calls = [];
  const impl = async (url) => {
    const u = new URL(url);
    calls.push(u.search);
    if (failAt && calls.length === failAt) return new Response('boom', { status: 503 });
    const page = Number(u.searchParams.get('PageNumber'));
    const half = Math.ceil(releases.length / 2);
    const batch = page === 1 ? releases.slice(0, half) : page === 2 ? releases.slice(half) : [];
    const next = page < 2 ? `${u.origin}${u.pathname}?dateFrom=${u.searchParams.get('dateFrom')}&dateTo=${u.searchParams.get('dateTo')}&PageNumber=${page + 1}` : undefined;
    return Response.json({ releases: batch, links: next ? { next } : {} });
  };
  return { impl, calls };
};

test('fetchWindow follows links.next and refuses foreign hosts', async () => {
  const { impl, calls } = fakeApi(fx.releases.slice(0, 10));
  const w = await fetchWindow({ base: 'https://api.test', from: '2026-08-01', to: '2026-08-07', deadline: Date.now() + 10000, fetchImpl: impl });
  assert.equal(w.complete, true);
  assert.equal(w.releases.length, 10);
  assert.equal(calls.length, 2);

  const evil = async () => Response.json({ releases: [fx.releases[0]], links: { next: 'https://evil.test/api/OCDSReleases?PageNumber=2' } });
  await assert.rejects(fetchWindow({ base: 'https://api.test', from: 'a', to: 'b', deadline: Date.now() + 10000, fetchImpl: evil }), /another host/);
});

test('runSync backfills, records progress, and resumes with overlap', async () => {
  let saved = null;
  const { impl, calls } = fakeApi(fx.releases);
  const run = await runSync({ load: async () => saved, save: async (s) => { saved = structuredClone(s); }, base: 'https://api.test', now: NOW, backfillDays: 14, fetchImpl: impl });
  assert.equal(run.complete, true);
  assert.equal(run.error, null);
  assert.equal(run.windows, 3); // 15 days in 7-day windows
  assert.equal(saved.syncedThrough, '2026-09-01');
  assert.ok(run.open > 0);
  assert.equal(saved.updatedAt, run.at);
  assert.ok(Object.values(saved.tenders).every((t) => Date.parse(t.closes) > NOW));

  calls.length = 0;
  await runSync({ load: async () => saved, save: async (s) => { saved = structuredClone(s); }, base: 'https://api.test', now: NOW + 3600000, fetchImpl: impl });
  assert.match(calls[0], /dateFrom=2026-08-30/);
});

test('runSync keeps the cursor and stores the error when eTenders fails', async () => {
  let saved = { syncedThrough: '2026-08-20', tenders: {}, updatedAt: 'earlier' };
  const { impl } = fakeApi(fx.releases, { failAt: 3 });
  const run = await runSync({ load: async () => saved, save: async (s) => { saved = s; }, base: 'https://api.test', now: NOW, fetchImpl: impl });
  assert.equal(run.complete, false);
  assert.match(run.error, /503/);
  assert.equal(run.windows, 1);
  assert.equal(saved.syncedThrough, '2026-08-24');
  assert.equal(saved.lastRun.error, run.error);
});

test('parseQuery whitelists every parameter', () => {
  const ok = parseQuery(new URLSearchParams('q=laptops&province=Gauteng&groups=it,construction&within=14&page=2'));
  assert.deepEqual(ok.value.groups, ['it', 'construction']);
  for (const bad of ['province=Mars', 'groups=it,nope', 'within=5', 'page=0', 'page=abc', 'id=../../etc', 'q=' + 'x'.repeat(81)]) {
    assert.ok(parseQuery(new URLSearchParams(bad)).error, bad);
  }
});

test('queryTenders filters, sorts soonest first and paginates', () => {
  const map = {};
  mergeReleases(map, fx.releases);
  const all = Object.values(map);
  const q = (s) => queryTenders(all, parseQuery(new URLSearchParams(s)).value, NOW);

  const r = q('');
  assert.equal(r.total, all.filter((t) => Date.parse(t.closes) > NOW).length);
  const closes = r.items.map((t) => Date.parse(t.closes));
  assert.deepEqual(closes, [...closes].sort((a, b) => a - b));
  assert.equal(r.items[0].description, undefined, 'list view omits the long fields');

  const prov = all[0].province;
  assert.ok(q('province=' + encodeURIComponent(prov)).items.every((t) => t.province === prov));
  const grp = all[0].group;
  assert.ok(q('groups=' + grp).items.every((t) => t.group === grp));
  assert.ok(q('within=7').items.every((t) => Date.parse(t.closes) - NOW < 9 * 86400000));
  const word = all[0].buyer.split(' ')[0];
  assert.ok(q('q=' + encodeURIComponent(word)).total >= 1);
  assert.equal(q('q=zzzznotathing').total, 0);
  assert.equal(q('page=999').page, r.pages);
});
