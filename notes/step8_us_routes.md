# Step 8: US routes (adsb.lol) and the data architecture

- **Repo:** https://github.com/jhjaltason/Travel-dashboard
- **Site (GitHub Pages):** https://jhjaltason.github.io/Travel-dashboard/ (works once Pages is switched on, see "Still to do")
- **Time:** started 2026-12-13 23:12 UTC, finished 2026-12-14 about 04:00 UTC: roughly 2 hours of work plus about 2.5 hours lost to the codespace restart. Backfill version 1 ran 23:24–00:10 UTC; version 2 ran 03:06–03:45 UTC (20 parallel jobs, about 50 s per day).

## Status

| Part | Status |
|---|---|
| Fixes from step 7 | done |
| adsb.lol processing script | done, tested on single days |
| GitHub Actions: adsb.lol backfill (365 days, 20 parallel jobs) | **finished**. Version 2 (better airport detection in the mountains) processed 362 days in GitHub Actions; 2026-04-09 failed there and was redone in the codespace |
| GitHub Actions: adsb.lol daily job (07:00 UTC, rebuilds the site) | in main, first run tomorrow |
| GitHub Actions: OPDI monthly job (5th of the month, rebuilds the site) | in main |
| Dashboard: Americans, Americans in Europe, US detail pages | done, with the version 2 adsb.lol data (14 Dec 2025 – 12 Dec 2026) |
| Merged into main, site bundled into docs/, pushed | done |
| GitHub Pages switched on | **not done**: the codespace token may not do it (HTTP 403). One click, see below |

## Fixes from step 7

- **Colour scale:** the darkest green is now the busiest month of a *leisure* destination in that region: Côte d'Azur in Europe (2,511 arrivals a month), Palm Beach in the US (6,329). The detail pages use the same scale; busier business cities simply get the darkest green.
- **Technical stops.** The plain rule ("the jet departs again within 3 hours") would remove 36.5% of all European arrivals and 39.7% of US ones. Most of those are drop-offs: the jet leaves passengers and flies home or to the next pick-up, which is a real visit. Mykonos, for example, has 92% quick turns.
  - So a technical stop is now a quick turn *on the way*: the previous origin → stop → next destination is at most 25% longer than flying direct. This is based on the data only, with no airport names.
  - **Europe (OPDI):** removes 114,203 of 2,026,735 arrivals (5.6%), for example 6% at Nice and 5% at Le Bourget. Routes start where the jet came from before the stop (A → stop → B counts as A → B).
  - **Limitation:** OPDI does not know where a transatlantic flight came from, so the "on the way" test cannot be done there. Shannon (1% flagged) and Keflavík (0%) are mostly *not* caught in the OPDI counts. They are business places, not in the leisure calendar.
  - **adsb.lol:** removes 414,568 of 3,019,520 arrivals (13.7%); the plain rule would remove 38.5%. There, Shannon and Keflavík *are* caught (about 34% and 43% of their arrivals in version 1), because the ocean crossing stays one flight. The "Americans in Europe" list therefore shows real destinations (London, Paris, Côte d'Azur, Milan, Geneva), not fuel stops.
- **Name widths:** the calendar name column is wider (215 px), and names in the route and bar lists wrap instead of being cut.
- **Italy:** Sardinia/Costa Smeralda (Olbia), Sardinia South (Cagliari) and Amalfi Coast & Capri (Naples, Salerno) are all set up as leisure metro areas. Lake Como has no airport; its jets land at Milan or Lugano.
  - In the 2022–25 average they rank 28th (Sardinia, 262 a year) and lower, because OPDI barely covered Sardinia and southern Italy before 2025. Olbia had 42–65 private jet arrivals a year in 2022–2024, then 877 in 2025 and 1,392 in 2026 to September.
  - They are not "just below the top 15", so the calendar stays at 15. With 2026 numbers Sardinia would be around 15th; worth revisiting once 2025–2026 become the base years.

## The four sources

| Source | Used for |
|---|---|
| OPDI (EUROCONTROL) | Europe: season calendar, routes, European home bases |
| adsb.lol | US routes, US home bases, US → Europe routes (latest 12 months) |
| FAA TFMSC | US season calendar and US rising destinations only |
| OurAirports | airport lookup |

- The FAA departures map (the old client proxy) and the FAA aircraft registry are removed (`scripts/convert_faa_registry.py` and its data).
- The site runs every query in the visitor's browser. So `scripts/build_site_data.py` builds small tables in `docs/data/`, all under 20 MB:
  - `airport_metro`, `destination_months`, `route_months`: what the dashboard reads;
  - `europe_flight_months`, `adsb_flight_months`, `airports`, `countries`, `faa_business_jets`: inputs for the GitHub Actions rebuilds.
- `storage.malloy` only names these files.

## adsb.lol

- **One day:** `scripts/adsb_day.py`.
  1. Picks one release per day: the largest prod/staging, never mlatonly, never combined.
  2. Streams the day's tar (about 3.5 GB) without saving it.
  3. Opens only business jet traces: about 5,000–7,000 of 50,000–90,000 aircraft a day, filtered by type code in the tar1090-db aircraft database. 688 military and 88 government jets are dropped from that database.
  4. Cuts the traces into flights and finds the airports, keeping a small parquet file per day.
  - It takes about 50 seconds per day on GitHub's runners.
- **Planning:** `scripts/adsb_plan.py` lists the releases once. 364 of 365 days have one: 6 May 2026 is missing, and 5 and 7 May are partial.
- **Combining:** `scripts/adsb_combine.py` applies the quality rules below and estimates home bases with the same rolling 12-month method as Europe.
- **Result (version 2, 14 Dec 2025 – 12 Dec 2026, 363 days):** **3,290,942 private jet flights, 82.9% with both airports known** (version 1: 74.2%). 10,855 flights a year go direct from the US to Europe (refuelling stops counted through).
- **Mountain airports:** receivers lose jets behind the Rockies at 15–20,000 ft. In version 1, Aspen got 0 adsb.lol arrivals and Vail 41.
  - Version 2 adds two looser airport rules: tracks that end within 25 km and 6,000 ft of an airport, and, for high airports only, within 60 km and below 22,000 ft.
  - Over the year, Aspen went from 0 to 4,789 adsb.lol arrivals (the FAA counts about 17,900), Vail to 7,341, Jackson to 4,266 and Sun Valley to 802.
  - Ski resorts stay undercounted in adsb.lol, and between Aspen and Vail the airport is approximate. Their season calendar uses FAA data, which is complete; their routes come from adsb.lol (Aspen: Los Angeles, Dallas–Fort Worth, Houston).

## Data quality checks

| Rule | Result |
|---|---|
| One release per day | 0 days with more than one release (the planner picks one) |
| Flights across midnight | 151,350 flights stitched (the end of day D joined with the start of D+1, at most 30 minutes apart) |
| De-duplication on aircraft + departure minute + airports | 0 duplicates; checked again after combining: 0 |
| European arrivals only from OPDI | yes: `destination_months` Europe rows come from OPDI only; adsb.lol is only in `route_months` with `source = 'adsb'` |
| US season and growth only from FAA, no growth from adsb.lol | yes: adsb.lol has no growth measure; routes use "latest 12 months" |
| Airport codes FAA ↔ ICAO | adsb.lol US airports get the FAA code (KTEB → TEB); renamed airports use the FAA data's code (Palm Beach DJT → PBI). 93.7% of adsb.lol US arrivals match an FAA airport (95.4% in version 1, before the extra mountain and small-field matches); the rest are small airfields, added to the airport list |
| Military and government left out | database military flag + the trace's own flag; government and air ambulance operators by name (`filters/government_operators.csv`) |
| Same airport / same metro area | 3,604 adsb.lol flights that landed where they took off are removed; routes within one metro area are left out in the model, for Europe too |
| Files under 100 MB | largest site file 19.5 MB (`route_months`); `docs/` about 56 MB in total |

## Dashboard

- **Main page:** still three sections.
- **Where clients come from:**
  - **Europeans:** home-base map plus top 10 routes.
  - **Americans:** the same layout, from adsb.lol: New York, Dallas–Fort Worth, Naples, Atlanta and Los Angeles are the top home bases; the top routes are New York → Miami, Los Angeles → Las Vegas, New York → Fort Lauderdale.
  - **Americans in Europe:** map plus top 10 US metro areas flying direct to Europe, each with its main destination and peak month. New York (3,386 flights a year), Los Angeles, Washington DC, San Francisco, Miami, Boston …
- **US destination pages:** where the jets come from (by state) and top routes, from adsb.lol. Example: Palm Beach, from Florida, New Jersey and New York; New York → Palm Beach 1,514 a year, peaks in March.
- **Checked:** `malloyyo lint` passes, and all queries and pages render with real data in the dev server. **Not checked in a real browser**, and the bundled site has not been opened on GitHub Pages yet.

## Automatic updates

- **adsb.lol daily (07:00 UTC):** processes yesterday (and the day before, if missing), adds it to the `adsb-days` release, combines the latest 365 days, rebuilds `docs/` and pushes.
- **OPDI monthly (5th, 05:00 UTC):** downloads all OPDI months, rebuilds Europe and `docs/`, and pushes.
- **FAA TFMSC:** still a manual export (the FAA site needs a form). `docs/data/faa_business_jets.parquet` is updated by hand with `scripts/convert_faa.py`.

## Still to do

1. **Switch on GitHub Pages** (the codespace token is not allowed to):
   - GitHub → Settings → Pages → *Deploy from a branch* → `main`, folder `/docs` → Save; or
   - in a terminal with your own login: `gh api -X POST repos/jhjaltason/Travel-dashboard/pages -f 'source[branch]=main' -f 'source[path]=/docs'`.
2. 2025-12-13 in the `adsb-days` release is a version 1 file outside the 12-month window; the daily job drops days older than 366 days.
3. Workflows can only be started from GitHub, not from the codespace. The backfill starts when its workflow file changes on main; the daily and monthly jobs also have a "Run workflow" button.
