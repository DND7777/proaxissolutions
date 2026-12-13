// Local stand-in for the eTenders OCDS API, for development and end-to-end tests.
// Serves tests/fixtures/releases.json with every date shifted so the tenders are open today,
// paged like the real API (links.next). Run: npm run mock:etenders  (port 8787, or PORT=...)
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const fx = JSON.parse(readFileSync(new URL('./fixtures/releases.json', import.meta.url), 'utf8'));
const port = Number(process.env.PORT) || 8787;
const PER_PAGE = 15;

// Whole days only, so real closing times (mostly 11:00) keep their hour.
const shift = Math.round((Date.now() - Date.parse(fx.now)) / 86400000) * 86400000;
const move = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(v)) return v;
  const keepZ = v.endsWith('Z');
  const d = new Date(Date.parse(keepZ ? v : v + 'Z') + shift);
  // keep the eTenders "Z" labelling of South African wall-clock times
  return d.toISOString().replace('.000Z', 'Z');
};
const deepMove = (o) => {
  if (Array.isArray(o)) return o.map(deepMove);
  if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, deepMove(v)]));
  return move(o);
};
const releases = deepMove(fx.releases);

export const startMock = (listenPort = port) => new Promise((resolve) => {
  const server = createServer((req, res) => handle(req, res, server.address().port));
  server.listen(listenPort, '127.0.0.1', () => resolve(server));
});

function handle(req, res, port) {
  const u = new URL(req.url, `http://localhost:${port}`);
  if (u.pathname !== '/api/OCDSReleases') { res.writeHead(404).end(); return; }
  const from = u.searchParams.get('dateFrom') || '0000-00-00';
  const to = u.searchParams.get('dateTo') || '9999-99-99';
  const page = Math.max(1, Number(u.searchParams.get('PageNumber')) || 1);
  const inWindow = releases.filter((r) => r.date.slice(0, 10) >= from && r.date.slice(0, 10) <= to);
  const batch = inWindow.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const more = page * PER_PAGE < inWindow.length;
  const next = more ? `http://localhost:${port}/api/OCDSReleases?dateFrom=${from}&dateTo=${to}&PageNumber=${page + 1}` : undefined;
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ uri: u.href, publishedDate: new Date().toISOString(), releases: batch, links: next ? { next } : {} }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startMock().then(() => console.log(`mock eTenders on http://localhost:${port} (${releases.length} releases)`));
}
