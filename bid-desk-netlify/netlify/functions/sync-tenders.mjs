// Scheduled hourly: pulls new and changed releases from the National Treasury eTenders OCDS API
// into the "tenders" Netlify Blobs store. Safe to re-run; resumes where the last run stopped.
import { getStore } from '@netlify/blobs';
import { runSync, DEFAULT_BASE } from '../lib/etenders.mjs';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export default async () => {
  const store = getStore({ name: 'tenders', consistency: 'strong' });
  const base = process.env.ETENDERS_BASE_URL || DEFAULT_BASE;
  const backfillDays = clamp(Number(process.env.SYNC_BACKFILL_DAYS) || 70, 7, 120);
  const run = await runSync({
    load: () => store.get('state', { type: 'json' }),
    save: (state) => store.setJSON('state', state),
    base,
    backfillDays,
  });
  console.log(JSON.stringify({ msg: 'sync-tenders', ...run }));
  if (run.error) console.error(JSON.stringify({ msg: 'sync-tenders failed', error: run.error }));
};

export const config = { schedule: '@hourly' };
