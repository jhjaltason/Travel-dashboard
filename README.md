# Where private jets land

An interactive dashboard about private jet travel in Europe and the United States: where private jets land, in which months, and where their passengers come from.

**Live site:** https://jhjaltason.github.io/Travel-dashboard/

## What the dashboard shows

- **Market size:** private jet flights per year in the US and in Europe, from the same source and with the same rule for both regions.
- **Season calendar:** the 15 biggest leisure destinations in each region, month by month.
  - Circle size = number of arrivals.
  - Colour = each destination's own busy and quiet months.
- **Where clients come from:** four tabs (Europeans, Americans, Americans in Europe, Europeans in America). Each has a map of where the jets are based and the top 10 routes to leisure destinations.
- **Rising destinations:** places with at least 10% more arrivals in 2025 than in 2024.
- **Destination page:** for any destination, its monthly pattern, where its jets come from and its top routes.

## Data sources

| Source | What it is | Why it is needed |
|---|---|---|
| **OPDI** (EUROCONTROL) | Flight lists for European airspace, 2022 to today | The best long history for Europe: season calendar, routes and home bases in Europe |
| **FAA TFMSC** | Monthly business jet arrivals per US airport | Official US counts: US season calendar and US growth |
| **adsb.lol** | Open aircraft position data from volunteer receivers (ODbL) | The only open source with individual US flights: US routes, flights between the US and Europe, and the market size for both regions |
| **OurAirports** | Airport codes, names and coordinates | Links the other three sources together and groups airports into metro areas (for example Nice + Cannes = Côte d'Azur) |

Each source has one role. Counts from different sources are never added together.

## How the data is fetched and cleaned

- **Private jets only:** business jet aircraft types; military and government aircraft are removed (aircraft flags and a list of government operators).
- **Flights from positions (adsb.lol):** an aircraft's track is split into flights when it lands or is out of contact. Each end is matched to the nearest airport, with wider limits at mountain airports such as Aspen, where receivers lose aircraft behind ridges.
- **One count per flight:** duplicates are removed, and flights that cross midnight are joined.
- **Refuelling stops left out:** a stop counts as technical when the jet leaves again within 3 hours and the stop is on the way (the detour is at most 25%). The trip is counted from its real origin.
- **Home base:** the airport each jet uses most over 12 months.
- **No one-jet patterns:** a route, origin or home base is shown only if at least 5 flights a year remain after removing the single jet with the most flights on it.
- **Typical year:** the 2022–2025 average (OPDI, FAA) or the latest 12 months (adsb.lol). Months with missing days are scaled up.

## Tools

- **Python** and **DuckDB**: download, clean and summarise the data (`scripts/`).
- **Malloy** (malloyyo): the data model and queries (`*.malloy`), with React dashboards (`dashboards/`).
- **GitHub Actions**: scheduled data updates (`.github/workflows/`).
- **GitHub Pages**: hosts the site from `docs/`. Queries run in the visitor's browser (DuckDB-WASM) on small, pre-computed tables.

## Automatic updates

- **Daily** (`adsb-daily.yml`): processes the newest adsb.lol days, keeps the latest 365 days, rebuilds the site tables and publishes.
- **Monthly** (`opdi-monthly.yml`): downloads the newest OPDI month and rebuilds the European tables.
- The FAA file is refreshed by hand when a new month is released (it changes once a month).

## Main limitations

- **Proxy, not customer data:** jet movements and home bases indicate where wealthy travellers go and live; they do not identify the passengers.
- **Coverage:**
  - adsb.lol depends on volunteer receivers, so remote areas and some flight ends are missing (about 83% of flights have both ends known).
  - OPDI covered fewer Italian and Greek airports before 2025.
  - FAA counts only flights with a flight plan at US airports.
- **Different sources per region:** the season calendars use OPDI (Europe) and FAA (US), so compare their sizes with care. The market-size figures use one source for both.
- **Short history for adsb.lol:** only the latest 12 months, so no growth figures come from it.

## Licence and attribution

The flight data from adsb.lol is used under the [Open Database License (ODbL 1.0)](https://opendatacommons.org/licenses/odbl/1-0/); the derived tables in `docs/data/` are shared under the same license. Other sources: [OPDI / EUROCONTROL](https://www.opdi.aero/), [FAA TFMSC](https://aspm.faa.gov/tfms/sys/Main.asp), [OurAirports](https://ourairports.com/data/) (public domain).
