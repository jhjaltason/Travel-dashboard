# Step 8: US routes (adsb.lol) and the data architecture

Started 2026-12-13 23:12 UTC. The codespace restarted around 2026-12-14 00:00 UTC; this file records where things stood then and is updated as the work goes on.

## Status after the restart

| Part | Status |
|---|---|
| Fixes from step 7 (colour scale, technical stops, name widths, Italy check) | done in code, not yet committed |
| adsb.lol processing script (`scripts/adsb_day.py`, `adsb_plan.py`, `adsb_combine.py`) | done, tested on one day, committed |
| GitHub Actions: backfill of 365 days | **finished, success**: 364 day files in the `adsb-days` release (6 May 2026 has no adsb.lol release) |
| GitHub Actions: daily adsb.lol job, monthly OPDI job | written and committed; first run still to come |
| Europe rebuilt with technical stops | done (`data/europe_private_jets.parquet`, 95 MB, not published) |
| Site tables in `docs/data/` | Europe part built; adsb.lol part still to build |
| Dashboard (Americans tab, Americans in Europe tab, US detail pages) | code written; to test with adsb.lol data |
| Merge into main, GitHub Pages | branch merged into main once (to start the backfill); Pages not enabled yet |

The rest of this file is filled in when the work is finished.
