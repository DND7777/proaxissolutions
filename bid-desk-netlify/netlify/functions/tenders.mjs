// GET /api/tenders            -> one page of open tenders (filters: q, province, groups, within, page)
// GET /api/tenders?id=<ocid>  -> one open tender with documents and contact details
// Reads the snapshot that sync-tenders keeps in Netlify Blobs; never calls eTenders directly.
import { getStore } from '@netlify/blobs';
import { parseQuery, queryTenders } from '../lib/etenders.mjs';

const TTL_MS = 120000;
let cache = { at: 0, data: null };

async function loadSnapshot() {
  if (cache.data && Date.now() - cache.at < TTL_MS) return cache.data;
  const state = await getStore('tenders').get('state', { type: 'json' });
  const data = state && state.tenders
    ? { byId: state.tenders, list: Object.values(state.tenders), updatedAt: state.updatedAt || null }
    : null;
  // Cache only a real snapshot, so the first sync shows up immediately.
  if (data) cache = { at: Date.now(), data };
  return data;
}

const json = (status, body, cacheable = false) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'cache-control': cacheable ? 'public, max-age=60' : 'no-store',
    ...(cacheable ? { 'netlify-cdn-cache-control': 'public, durable, s-maxage=300, stale-while-revalidate=600' } : {}),
  },
});

export default async (req) => {
  if (req.method !== 'GET') return json(405, { error: 'Method not allowed.' });
  const parsed = parseQuery(new URL(req.url).searchParams);
  if (parsed.error) return json(400, { error: parsed.error });

  let data;
  try {
    data = await loadSnapshot();
  } catch (e) {
    console.error(JSON.stringify({ msg: 'tenders: snapshot read failed', error: String(e && e.message) }));
    return json(503, { error: 'The tender list is unavailable right now. Try again in a few minutes.', code: 'store_error' });
  }
  if (!data) return json(503, { error: 'Live tenders are still loading. Try again in a few minutes.', code: 'not_ready' });

  const now = Date.now();
  const q = parsed.value;
  if (q.id) {
    const t = data.byId[q.id];
    if (!t || !(Date.parse(t.closes) > now)) return json(404, { error: 'This tender has closed or is no longer listed.', code: 'gone' });
    return json(200, { updatedAt: data.updatedAt, tender: t }, true);
  }
  return json(200, { updatedAt: data.updatedAt, ...queryTenders(data.list, q, now) }, true);
};

export const config = { path: '/api/tenders' };
