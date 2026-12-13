// Integration test: the real Netlify function handlers against a local Blobs server and the mock eTenders API.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BlobsServer } from '@netlify/blobs/server';
import { setEnvironmentContext } from '@netlify/blobs';
import { startMock } from '../mock-etenders.mjs';

let blobs; let mock; let dir;
let tenders; let sync; let status;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'bd-blobs-'));
  blobs = new BlobsServer({ directory: dir, token: 'test-token' });
  const { port } = await blobs.start();
  const url = `http://127.0.0.1:${port}`;
  setEnvironmentContext({ siteID: 'test-site', token: 'test-token', edgeURL: url, uncachedEdgeURL: url });
  mock = await startMock(0);
  process.env.ETENDERS_BASE_URL = `http://127.0.0.1:${mock.address().port}`;
  process.env.SYNC_BACKFILL_DAYS = '120';
  ({ default: tenders } = await import('../../netlify/functions/tenders.mjs'));
  ({ default: sync } = await import('../../netlify/functions/sync-tenders.mjs'));
  ({ default: status } = await import('../../netlify/functions/status.mjs'));
});

after(async () => {
  await blobs.stop();
  await new Promise((r) => mock.close(r));
  rmSync(dir, { recursive: true, force: true });
});

const get = (qs = '') => tenders(new Request('http://localhost/api/tenders' + qs));

test('before the first sync the API says it is not ready', async () => {
  const res = await get();
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, 'not_ready');
  assert.equal((await (await status()).json()).code, 'not_ready');
});

test('sync fills the store and the API serves open tenders', async () => {
  await sync();
  const st = await (await status()).json();
  assert.equal(st.ok, true);
  assert.equal(st.lastRun.error, null);
  assert.ok(st.open > 0, 'some tenders are open');

  // the earlier "not ready" answer must not be cached
  const res = await get('?page=1');
  assert.equal(res.status, 200);
  assert.ok((await res.json()).total > 0);
});

test('list, filters, detail, cache headers and validation', async () => {
  const call = get;

  const res = await call('');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('netlify-cdn-cache-control'), /s-maxage=300/);
  const body = await res.json();
  assert.ok(body.total > 0 && body.items.length > 0);
  assert.ok(body.updatedAt);
  const first = body.items[0];
  assert.equal(first.description, undefined);

  const one = await call('?id=' + encodeURIComponent(first.id));
  assert.equal(one.status, 200);
  const t = (await one.json()).tender;
  assert.equal(t.id, first.id);
  assert.ok(Array.isArray(t.docs));

  assert.equal((await call('?id=ocds-9t57fa-999999999')).status, 404);
  assert.equal((await call('?province=Atlantis')).status, 400);
  assert.equal((await call('?within=3')).status, 400);
  assert.equal((await tenders(new Request('http://localhost/api/tenders', { method: 'POST' }))).status, 405);

  const prov = await (await call('?province=' + encodeURIComponent(first.province))).json();
  assert.ok(prov.items.every((x) => x.province === first.province));
});

test('a second sync run is idempotent', async () => {
  const before = (await (await status()).json()).open;
  await sync();
  const after = await (await status()).json();
  assert.equal(after.open, before);
  assert.equal(after.lastRun.error, null);
});
