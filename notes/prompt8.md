Next step: add US routes and clean up the data architecture. Work through everything end to end without stopping to ask.

FIXES FROM STEP 7:
- Season calendar colour scale: the darkest green must be the busiest month among the destinations actually shown in that region's calendar (leisure destinations), not a business metro like London. Same scale on the detail pages.
- Technical stops: an arrival is not a destination visit if the same jet departs again within 3 hours. Exclude these from destination counts, routes and the Americans in Europe list (this removes refuelling stops like Shannon and Reykjavik based on the data, not by name). Report how many arrivals this removes.
- Keep the FAA registry and the current Americans in Europe tab until the adsb.lol US to Europe routes are working. Only then replace it.
- Make the name columns wide enough that names like "Marbella & Costa del Sol" and "Verona & Lake Garda" are not cut off, also in the routes lists.
- Italy: check whether Sardinia/Costa Smeralda (Olbia), Amalfi Coast/Capri (Naples, Salerno) and Lake Como are set up as leisure metro areas, and how many arrivals a year each has. If they are just below the top 15, show the top 20 instead.

FINAL DATA ARCHITECTURE: four sources, one role each:
- OPDI: Europe (season calendar, routes, European home bases).
- adsb.lol: US routes, US home bases, and US to/from Europe routes. Same method as Europe.
- FAA TFMSC: only the US season calendar and US rising destinations (official counts, long history).
- OurAirports: airport lookup.
When adsb.lol works, remove what no longer fits: the FAA departures map as client proxy and the FAA registry.

NEW SOURCE: adsb.lol open historical data (GitHub releases of adsblol/globe_history_2025 and globe_history_2026, ODbL license, no login). Each release is one day, with one file per aircraft including registration and aircraft type.

1. Processing script: download one day, only open files of aircraft that pass the private jet filter (typecode and aircraft database), cut traces into flights, find departure and arrival airports (OurAirports, low altitude near an airport), save a small parquet per day, delete raw files. Test on one day and fix problems before going on.
2. GitHub Actions: a workflow that processes the latest 12 months in parallel jobs (as many as GitHub allows for free), each uploading a parquet artifact. Commit, push to main and start it. Also a daily job for yesterday, so the US data updates itself.
3. US home bases with the same rolling 12-month method as Europe.
4. Dashboard:
   - Tab "Americans": same layout as "Europeans": map of where US jets are based and top 10 routes with peak month.
   - Tab "Americans in Europe": top US metro areas flying to European destinations (US to Europe routes from adsb.lol), with peak month.
   - US destination detail pages: where its jets come from and top routes, like Europe.
5. When the jobs finish, combine the artifacts and rebuild.

DATA QUALITY RULES (check every one and report the result):
- adsb.lol publishes several releases per day (prod-0, prod-1, staging). Use only ONE per day (the largest), never combine them.
- Stitch flights that cross midnight across two day files, so each flight is counted once.
- Deduplicate on aircraft, departure time and airports, so the daily job and the backfill never store the same flight twice.
- European arrival counts come only from OPDI. Never add adsb.lol flights to OPDI counts.
- US season calendar and US growth come only from FAA. Never add FAA and adsb.lol together. Never compute growth from adsb.lol, because its coverage grows over time.
- Airport codes: FAA uses 3-letter codes (TEB), adsb.lol and OurAirports use 4-letter ICAO codes (KTEB). Map them so metro areas match across all sources.
- Exclude military and government aircraft in adsb.lol (use its military flag and known government operators), as in the FAA data.
- Exclude flights that depart and land at the same airport, and flights between two airports in the same metro area. Apply this to the Europe routes too.
- Keep every data file used by the dashboard under 100 MB so it can be published on GitHub Pages.

AFTER ALL OF THE ABOVE: make the dashboard live, even if the adsb.lol jobs are still running.
1. Merge the private-jet-filter branch into main.
2. Move the data files the dashboard needs to docs/ (only change storage.malloy), bundle the dashboard with malloyyo dashboard bundle --out docs, and publish it on GitHub Pages from main /docs.
3. Add a GitHub Actions job that downloads new OPDI months each month and rebuilds the site, and make the adsb.lol daily job rebuild the site too.
4. Commit and push everything.

Write progress and results to notes/step8_us_routes.md: time taken, number of flights, share with both ends known, the result of each data quality check and fix, and the public GitHub Pages link and repo link. If the adsb.lol data is not finished, say so.
