# Bid Desk — STATUS

**Last Updated:** 2026-12-13
**Active App:** Claude Code (VS Code), branch `bid-desk-v1`

## Completed (Phase A: real product, no accounts)
- Live tenders: hourly `sync-tenders` (eTenders OCDS API → Netlify Blobs), `/api/tenders` (filter, search, paginate, detail), `/api/status`
- OCDS mapping verified against real 2026 data (3,056 records): SAST times (eTenders labels them Z), 16 plain-language category groups, placeholder phones dropped, https-only document links
- App: live list + detail (official docs, briefing, contact), company categories/province matching, editable SBD 3.1 rows and SBD 6.1 goals (80/20, 90/10), bid snapshot survives tender closing, delete bid
- Data layer seam `public/app/api.js` (localStorage now, Supabase later); Your data page: export, import (validated), delete
- Privacy notice + terms (POPIA, Phase A scope), 404, strict CSP (no inline JS/CSS), site moved to `public/`
- Tests: 15 unit/integration (`npm test`), 6 Playwright E2E desktop + mobile (`npm run test:e2e`): all pass

## Decisions
- Sample-tender fallback dropped: an honest "still loading / try again" state instead of fake tenders
- Snapshot in Blobs, not per-request eTenders calls: the API is slow and paged
- Uploads stay metadata-only until Phase B storage exists

## Next Step
1. Netlify site (base dir `bid-desk-netlify`), deploy, confirm `/api/status` fills from the real eTenders API (not reachable from the dev PC)
2. Attorney review of privacy.html / terms.html
3. Phase B: Supabase (accounts, RLS, private file storage), Resend reminders, delete-account
