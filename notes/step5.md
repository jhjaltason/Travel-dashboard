# Step 5: the dashboard

Run it with `malloyyo dashboard dev` (or `npm run dev`) and open http://localhost:4173.
Nothing is published and nothing is committed yet.

## What I built

**Pages** (in `dashboards/`, each a `.malloy` file with the queries plus a `.jsx` file that draws the page):

| Page | What it shows |
|---|---|
| **Seasons** (home page, `index.jsx` sends you there) | 12 columns, Jan–Dec. Under each month: the top 5 leisure destinations that month with typical arrivals. At the bottom of each column: a bar for all leisure arrivals that month (together a small histogram). The current month is outlined and marked "now". With region "Both": one row for Europe and one for the US, never ranked together. "rising" tag next to growing destinations. Below: top 10 routes (client metro area → destination) with flights per year and peak month, with the note "Based on flights with a known departure airport (about 60%)". On small screens the timeline wraps into two rows of 6 months. |
| **Destinations** | Box with the top 10 rising destinations (2023→2025 growth, 2026 so far vs the same months of 2025, minimum 500 arrivals in 2023 and in 2025). Then one bubble map per region (bubble = arrivals) with a list next to it. |
| **Destination** (drill) | Typical arrivals per year, growth figures, a 12-month calendar from light green (quiet) to dark green (busy), where its jets come from (country of the real departure airport, flights per year) and its top 10 routes with peak month. For US destinations it says "Origins not available for US data". A picker lets you choose another destination. |
| **Clients** | The "Likely client location…" note, then one bubble map per region with a list. Europe = flights by jets based in the area (home base). US = business jet departures from the area. |
| **Client** (drill) | Same note, a green calendar of when they fly, the top 3 destinations of its jets for each month, and the top 10 destinations with their busiest months. For US areas: "Destinations not available for US data". |

Every destination name, route row and map bubble opens the destination page. Every client area opens the client page.

**On every page:** one region filter (Both / Europe / US), an "Include business cities" switch (off = leisure only), and an "About the data" line with sources and the latest month: Europe Sep 2026, US Oct 2026.

**Metro areas:** `filters/metro_areas.csv`, columns `region, airport_code, metro_area, metro_type, airport_name`. Europe uses ICAO codes, the US uses FAA codes. Edit this file to move an airport or switch a metro area between leisure and business; the dashboard picks it up on reload. Airports not in the file count under their own city as "business".

**Model** (Malloy):
- `storage.malloy`: every file path and the SQL that reshapes the files. This is the only file to change when the data moves (for example to `docs/` for GitHub Pages).
- `travel.malloy`: four documented sources:
  - `airport_metro`: airport → metro area.
  - `destination_months`: arrivals per airport and month, both regions.
  - `client_months`: home base (Europe) or departures (US) per airport and month.
  - `europe_flights`: one row per flight, with routes.
- Every source, field, measure and view has a description. Helper fields are `internal`. `#(agent)` rules tell an AI:
  - never add or rank Europe and US together;
  - use `typical_arrivals` for seasons, and `growth_2023_2025` / `growth_2026_so_far` for growth;
  - routes and origins exist only for Europe and must use flights with a known origin;
  - use the `rising_tags` view, not its own threshold.
- `givens.malloy`: the filters `REGION`, `SHOW_BUSINESS`, `METRO`, `CLIENT`.
- `index.malloy`: what the model publishes.
- **Ready for an FAA city-pair source:** join `airport_metro` twice, on `region = 'US'` and each end's FAA code. That gives US routes and origins the same way as Europe.

**Numbers:**
- "Typical" = the average of the full years 2022–2025.
- Europe months with missing days are scaled up to a full month (days in month ÷ days with data).
- US counts leave out military flights.

**Other files:**
- `package.json` with the map packages: `d3-geo`, `topojson-client`, `world-atlas`, `us-atlas`.
- Shared page code in `components/ui.jsx`.
- `.gitignore` now also ignores `node_modules/` and `data/*.xls` (the 452 MB FAA file).

## Base year check

Private jet flights per year:

| Year | Europe (OPDI) | per day | US business jet arrivals (FAA, no military) |
|---|---|---|---|
| 2022 | 681,903 | 1,264 | 2,453,774 |
| 2023 | 634,035 | 1,146 | 2,342,402 |
| 2024 | 643,460 | 1,166 | 2,364,978 |
| 2025 | 624,033 | 1,159 | 2,454,487 |
| 2026 | 452,759 (to Sep) | 1,216 | 2,128,435 (to Oct) |

2022 is clearly higher than 2023 in both regions (Europe −9% per day, US −4.5%). 2022 was the post-pandemic peak of business aviation. So 2023 is the right base year for growth, as planned.

## Problems and things to know

1. **I could not look at the pages in a real browser.** Installing the system libraries that headless Chrome needs was blocked. Instead I rendered every page in Node with the real query results from the dev server:
   - Seasons, Destinations and Clients, each with Both, Europe and US.
   - Côte d'Azur, Palm Beach and an empty destination page.
   - London and New York client pages.
   - Business cities switched on.

   All render without errors, the right messages appear, and the maps get their bubbles. Please check the layout, the maps and the mobile view yourself.
2. **Growth from 2023 is partly a data effect in Europe.** The share of flights with a known arrival airport was lowest in 2023 (64.0%, against 66.7% in 2022 and 67.4% in 2025). That alone adds about 5 points to every Europe 2023→2025 growth figure. Some airports also have holes: Florence had 1,172 private jet arrivals in 2022, 168 in 2023 and 671 in 2025. So:
   - The "rising" tag also requires 2025 to be above 2022, so a rebound from a 2023 gap does not count. Full rule: +20% from 2023 to 2025, at least 500 arrivals in both years, 2025 above 2022, and 2026 so far not below 2025.
   - The rising box keeps the ranking you asked for (2023→2025), but marks with * destinations where 2025 is still below 2022. Tuscany, at the top of the box (+179%), is one of these.
3. **2026 Europe may be undercounted.** Aircraft type fill drops to about 78% by Sep 2026 in OPDI. "2026 so far" for Europe should be read with care.
4. **The same name tops every month.** Côte d'Azur is #1 in Europe every month and Palm Beach is #1 in the US from January to April. Each month still has its own list: the seasons show in places 2–5 (ski areas in winter, Ibiza, Mallorca and Bodrum in summer) and in the bars.
5. **Client areas are estimates.**
   - In Europe, Côte d'Azur is the #3 "client area" because many charter jets are based at Nice. A home base is not where the owner lives.
   - In the US, departures include visitors flying home.
   - The page says this clearly ("Likely client location…").
6. **Metro areas still to tidy.** Airports not in `filters/metro_areas.csv` appear under their own town, so some small airfields show up as client areas or destinations (for example "Hook", "Wevelgem", "Schwäbisch Hall"). For US metros across states, the state shown is the alphabetically last of its airports' states ("Washington DC, VA"). Both are fixed by editing the CSV.
7. **Routes cover about 58% of flights** (flights with a known departure airport); the note on the page says "about 60%". The destination page shows the real share for each destination (67% for Côte d'Azur).
8. **Old repo layout.** `malloyyo lint` passes but says the root layout (`index.malloy` at the repo root, as in nyc-dashboard) is the old one; malloyyo now prefers `datasets/<name>/`. It still works and can be converted later.
9. **Before publishing:**
   - Drill clicks use the runtime's own "navigate" message. The static site listens for it too, but that is untested until the site is built.
   - Each page bundle is about 9 MB in dev. The detailed Europe map (`countries-50m`) adds about 0.7 MB; switch to `countries-110m` if the site feels slow.
   - The data files must move to `docs/` (change only `storage.malloy`).

## Update: redesign

The pages above were replaced by a cleaner design (the model and data are unchanged):

- **Main page (`seasons`), three parts:**
  1. **Season calendar.** A heatmap of the top 15 leisure destinations by 12 months, with Europe and US tabs that are never mixed.
     - Cells show only color: how busy the month is compared to the destination's own average month.
     - The peak month has a bold frame.
     - Each row ends with a size bar and a rounded label like "18k".
     - Above it: "Busiest right now", the 3 biggest destinations this month.
  2. **Where clients come from (Europe only).** A map with only the top 8 areas labeled, placed so labels never overlap, plus the top 10 routes ("London → Côte d'Azur · peaks Jul"), the proxy note, and one line on why the US cannot show this.
  3. **Rising destinations.** Horizontal bars, Europe and US side by side.
- **Destination detail page.** Opened by clicking any destination. It has a 12-month calendar, where its jets come from (Europe) and its top routes.
- **Exact numbers** appear only in hover text and on the detail page.
- **Removed:** the Destinations, Clients and Client pages, the US client map, the lists of names in the 12 columns, and the business-cities switch.
- **Fixed:** the detail page's title and dropdown could show different destinations. Both now read the same two filters (METRO and REGION), and the page only shows data that matches them.
- **New rising rule** (the `rising_destinations` view in the model): grew from 2023 to 2025, not down in 2026 so far against the same months of 2025, and at least 500 arrivals in 2023 and in 2025.
  - Only 6 European leisure destinations pass, so the Europe chart has 6 bars.
  - Tuscany (+179%) is at the top, but it is largely a rebound from a 2023 gap in the radar data (see problem 2 above).
