# Step 9: daily job fix, site check, faster and clearer site (2026-12-14)

## 1. Why "adsb.lol daily #1" failed (run 49254788987, 2026-12-14 09:29 UTC)

- **Main cause:** the bundle step failed with "Could not resolve d3-geo / topojson-client / world-atlas / us-atlas". The map libraries in package-lock.json were never installed in GitHub Actions.
  - Fix: an `npm ci` step in adsb-daily.yml and opdi-monthly.yml.
  - Checked locally: `npm ci` followed by `scripts/build_site.sh` builds without errors.
- **Second cause:** 2026-12-13 was "not processed" because adsb.lol published that day's release at 15:27 UTC, after the job had run.
  - Fix: new `scripts/adsb_update.py`. It looks back 3 days and processes a day when it is new or when its release has changed (for example, a larger release that appears later).
  - Tested both cases: days without a file were processed, and days already processed were reported "up to date".
- **Other changes:**
  - the window is now exactly 365 days;
  - the job runs `git pull --rebase` before it pushes.
- Pushed in commit 8c7a599. The next scheduled run is tomorrow at 07:00 UTC.

## 2. Live site check (https://jhjaltason.github.io/Travel-dashboard/)

- **Pages:** index, seasons and destination all return 200, and so do all assets and all data files.
- **Data:** the live data files are byte-identical to the committed ones. HTTP range requests work (206), which DuckDB-WASM needs.
- **Drill links:** every destination click builds `destination.html?$METRO=…&$REGION=…`.
  - Tested the URL round trip with malloyyo's own filter helper, using hard names: Côte d'Azur, Nantucket & Martha's Vineyard, Sardinia (Costa Smeralda).
  - The detail query returns the right destination for each one.
- **Rendering:** every page and every tab was rendered with real query results (server-side React render). There were no errors and no empty sections.
- **Not checked:** a real browser could not run in the codespace, because system libraries are missing. Clicking and load time in an actual browser are therefore not tested.

## 3. Improvements (commit 65e35a2)

- **Colours:**
  - Season calendar: 7-step ColorBrewer YlGn. The step boundaries are the quantiles of the 180 cells shown for the region, so each colour covers about 1/7 of the cells and the whole range is used. All rows share one scale, so big destinations stay darker. The legend shows the boundaries:
    - Europe: <54, 54–110, 110–160, 160–230, 230–280, 280–430, 430+ arrivals a month.
    - US: <800 … 3.3k+.
  - Detail page: the destination's own quietest month is lightest and its busiest is darkest (7 equal YlGn steps). The numbers stay in the cells. The legend reads "Colours compare months within this destination."
- **Client tabs:** Europeans, Americans, Americans in Europe, Europeans in America. Each tab has a map and the top 10 routes to leisure destinations, with peak month.
  - Americans in Europe (US-based jets): New York → Côte d'Azur (144 a year, peaks June), New York → Marbella, Los Angeles → Côte d'Azur, New York → Mallorca, Dubrovnik, Venice, Ibiza…
  - Europeans in America (Europe-based jets, adsb.lol): London → Miami (54 a year), Paris → Miami, London → The Hamptons, London → Fort Lauderdale… The numbers are small, because few European jets fly direct to US leisure destinations. The tab says so.
- **Destination picker:** Europe and the United States are two groups. Countries (Europe) and states (US, full names) are headings, sorted A–Z, with destinations A–Z under each.
- **Speed:**
  - `build_site_data.py views` pre-computes 7 small tables (docs/data/v_*.parquet, each under 30 KB). The pages no longer query the 19 MB route table.
  - The client tabs and the detail page's routes load only when they are opened or scrolled into view.
  - Other changes: the lighter 110m world map, and the landing page forwards to seasons.html before any script loads.

## 4. Load time

- **First visit to the main page**, compressed, as fetched from the live site:
  - page and site code: about 2.1 MB;
  - the DuckDB engine from jsDelivr: 6.2 MB;
  - data: about 45 KB.
- **Before:** the queries also read the 19 MB route table and the 650 KB arrivals table in many small range requests. That accounted for most of the 5–10 seconds.
- **Download times from this codespace:** 0.35 s for the main script and 0.17 s for the engine; every data file is under 0.13 s.
- **Estimate:** about 1.5–2 s until the main page is visible on a fast connection (first visit), and less on repeat visits (cached). On a slow mobile connection the fixed ~8 MB of malloyyo/DuckDB code still takes longer. That part is the framework and cannot be made smaller from this repo.
- These figures are estimates from download sizes and times, not a browser measurement. To measure, open the page with DevTools → Network → "Disable cache" and read the "Load" time.

## Notes

- "Payerne → Scottsdale" in Europeans in America: Payerne is a Swiss air base that is also used by business jets. Worth a look if it seems wrong.
- 2025-12-13 is an old version-1 day file that is still in the adsb-days release. It is outside the 365-day window and is not used.
