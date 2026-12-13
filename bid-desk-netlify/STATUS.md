# Bid Desk prototype — STATUS

Goal: clickable investor demo of Bid Desk (Proaxis Solutions). Static site, no backend, Netlify Drop.

## Built
- [x] index.html — landing page (Blueprint theme, cyanotype sheet)
- [x] app/ — working demo: Tenders (filters in URL), tender detail, Your documents (upload/photo, expiry dates, company details), My bids, bid checklist with SBD 1, SBD 4, SBD 6.1, SBD 3.1 pricing, mark handed in, outcome, print bid pack, Reset demo
- [x] Data saved in browser localStorage only (key biddesk.demo.v1); sample tenders close relative to today
- [x] Fonts self-hosted (fonts/), no external requests
- [x] Hallmark sloplint: landing 0 FAIL (1 WARN dismissed), app 0 FAIL; full click-through tested headless

## Decisions
- Sample data clearly labelled SAMPLE/Example; uploads keep file name + size only, file contents never stored
- Closing time 11:00 is a sample value

## Next
- Real backend (Supabase or TenderMatch SA) before any live user data
- Real eTenders feed for matching
