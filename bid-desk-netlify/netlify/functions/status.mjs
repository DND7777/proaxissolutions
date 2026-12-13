// GET /api/status -> health of the tender feed (no personal data). Used by the app banner and for monitoring.
import { getStore } from '@netlify/blobs';

export default async () => {
  let body;
  let status = 200;
  try {
    const state = await getStore('tenders').get('state', { type: 'json' });
    body = state
      ? { ok: true, updatedAt: state.updatedAt || null, syncedThrough: state.syncedThrough || null, open: Object.keys(state.tenders || {}).length, lastRun: state.lastRun || null }
      : { ok: false, code: 'not_ready' };
  } catch (e) {
    status = 503;
    body = { ok: false, code: 'store_error' };
  }
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
};

export const config = { path: '/api/status' };
