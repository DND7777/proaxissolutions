// Lightweight local server for end-to-end tests and quick previews (lighter than `netlify dev`).
// - serves public/ with the same headers netlify.toml sets for every page (CSP included)
// - routes /api/tenders and /api/status to the real function handlers
// - uses a throwaway local Netlify Blobs server and the mock eTenders API, synced once at start
// Run: node tests/serve.mjs   (PORT=8899 by default)
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdtempSync, rmSync } from 'node:fs';
import { join, extname, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { BlobsServer } from '@netlify/blobs/server';
import { setEnvironmentContext } from '@netlify/blobs';
import { startMock } from './mock-etenders.mjs';

const root = resolve(fileURLToPath(new URL('../public/', import.meta.url)));
const toml = readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8');
const pageHeaders = {};
const block = toml.split('[[headers]]').find((b) => /for = "\/\*"/.test(b)) || '';
for (const m of block.matchAll(/^\s*([A-Za-z-]+) = "(.*)"\s*$/gm)) if (m[1] !== 'for') pageHeaders[m[1]] = m[2];

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain', '.json': 'application/json' };

export async function startServer(port = Number(process.env.PORT) || 8899) {
  const dir = mkdtempSync(join(tmpdir(), 'bd-serve-'));
  const blobs = new BlobsServer({ directory: dir, token: 'local' });
  const { port: bport } = await blobs.start();
  const burl = `http://127.0.0.1:${bport}`;
  setEnvironmentContext({ siteID: 'local', token: 'local', edgeURL: burl, uncachedEdgeURL: burl });
  const mock = await startMock(0);
  process.env.ETENDERS_BASE_URL = `http://127.0.0.1:${mock.address().port}`;
  process.env.SYNC_BACKFILL_DAYS = '120';
  const { default: tenders } = await import('../netlify/functions/tenders.mjs');
  const { default: status } = await import('../netlify/functions/status.mjs');
  const { default: sync } = await import('../netlify/functions/sync-tenders.mjs');
  await sync();

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    const fn = url.pathname === '/api/tenders' ? tenders : url.pathname === '/api/status' ? status : null;
    if (fn) {
      const r = await fn(new Request(url, { method: req.method }));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
      return;
    }
    let p = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!p.startsWith(root)) { res.writeHead(403).end(); return; }
    if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
    const found = existsSync(p) && statSync(p).isFile() && (p === root || p.startsWith(root + sep));
    const file = found ? p : join(root, '404.html');
    res.writeHead(found ? 200 : 404, { ...pageHeaders, 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  const stop = async () => {
    await new Promise((r) => server.close(r));
    await new Promise((r) => mock.close(r));
    await blobs.stop();
    rmSync(dir, { recursive: true, force: true });
  };
  return { url: `http://127.0.0.1:${port}`, stop };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer().then(({ url }) => console.log(`Bid Desk local preview: ${url}/  (mock eTenders data)`));
}
