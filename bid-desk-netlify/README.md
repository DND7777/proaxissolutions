# Bid Desk

Open South African government tenders matched to a business, compliance documents tracked, SBD forms (1, 4, 6.1, 3.1) filled in. A Proaxis Solutions product. **Status: v1 beta, Phase A** (no accounts yet; user data stays on the user's device).

## How it works

| Part | What it does |
|---|---|
| `public/` | Static site: landing page, privacy, terms, 404, and the app in `public/app/` (vanilla JS modules, no build step) |
| `netlify/functions/sync-tenders.mjs` | Runs **hourly**. Pulls new and changed releases from the National Treasury eTenders OCDS API (`/api/OCDSReleases`) into Netlify Blobs (store `tenders`, key `state`). Resumes where it stopped; the first runs backfill 70 days |
| `netlify/functions/tenders.mjs` | `GET /api/tenders` (filters `q`, `province`, `groups`, `within`, `page`) and `GET /api/tenders?id=<ocid>`. Reads the Blobs snapshot only, CDN-cached 5 minutes |
| `netlify/functions/status.mjs` | `GET /api/status`: feed health (last run, open count, last error). No personal data |
| `netlify/lib/etenders.mjs` | Pure logic: OCDS mapping, merge, sync loop, query. Unit-tested |
| `public/app/api.js` | The app's only data layer. Phase A keeps company details, document records and bids in `localStorage` (`biddesk.v2`). Phase B swaps this for Supabase with the same methods |

eTenders publishes South African wall-clock times labelled `Z`; Bid Desk reads them as SAST (see `sastIso`).

## Local development

Requires Node 20+ (tested on 24).

```bash
npm install
npm test            # unit + function integration tests (local Blobs server + mock eTenders)
npm run test:e2e    # Playwright, desktop 1280px + mobile 390px, uses installed Google Chrome
node tests/serve.mjs   # light preview at http://127.0.0.1:8899/ with mock tender data and the real CSP
```

Full Netlify emulation (heavier): `npm run mock:etenders` in one terminal, then `ETENDERS_BASE_URL=http://localhost:8787 npx netlify dev`, then `npm run sync` to fill the store.

No Chrome? `npx playwright install chromium` and run with `PW_CHANNEL=chromium`.

## Deploy (Netlify)

1. New site from the `proaxissolutions` GitHub repo. **Base directory:** `bid-desk-netlify`. Build command and publish dir come from `netlify.toml` (no build; publishes `public/`).
2. No environment variables are needed in Phase A (`.env.example` lists the optional ones).
3. Deploy. Scheduled functions run on published deploys only: the first hourly run fills the store, and the backfill can take a few runs. Until then the app shows “Tenders are still loading”.
4. Check `https://<site>/api/status`: `ok: true`, `open` > 0, `lastRun.error: null`.
5. Add the custom domain (e.g. `biddesk.proaxissolutions.co.za`) in Netlify → Domain management.

## Operations

- **Feed failing:** `/api/status` shows `lastRun.error`; Netlify → Logs → Functions → `sync-tenders` has the detail. The app keeps serving the last good snapshot.
- **Data source:** National Treasury eTenders, Open Data Commons PDDL. It covers national and provincial entities; many municipalities and SOEs are missing or partial. The UI tells users to check the official tender documents.
- **Security headers:** strict CSP in `netlify.toml` (no inline scripts or styles). Keep it that way: set dynamic styles through the DOM (see `paint()` in `app.js`).

## Phase B (not built yet)

Supabase accounts (email OTP), Postgres with RLS, private document storage, reminder emails (Resend), account deletion. See `STATUS.md`.
