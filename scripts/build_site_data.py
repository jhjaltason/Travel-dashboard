"""Build the small tables the published dashboard reads, in docs/data/.

The site runs every query in the visitor's browser (DuckDB-WASM), so it reads small,
pre-built tables instead of the raw flight files. Four sources, one role each:

  OPDI (EUROCONTROL)  Europe: season calendar, routes, European home bases
  adsb.lol            US routes, US home bases, US <-> Europe routes
  FAA TFMSC           US season calendar and US rising destinations only
  OurAirports         airport lookup (codes, names, coordinates)

Parts (run the ones whose input changed; `model` always runs last):
  europe  data/europe_private_jets.parquet (scripts/build_europe.py)
            -> docs/data/europe_flight_months.parquet
  adsb    data/adsb_flights.parquet (scripts/adsb_combine.py)
            -> docs/data/adsb_flight_months.parquet, v_market.parquet (market size per region)
  inputs  data/airports.parquet, data/countries.parquet, data/faa_business_jets.parquet
            -> copied to docs/data/ (inputs for `model`, also in GitHub Actions)
  model   docs/data/* + filters/metro_areas.csv
            -> docs/data/airport_metro.parquet, destination_months.parquet, route_months.parquet

Rules kept here:
  - European arrival counts come only from OPDI; US season counts only from FAA. adsb.lol
    is never added to either, and no growth is computed from adsb.lol (its coverage grows).
  - Technical stops (quick turn on the way) are left out of destination counts and routes.
  - FAA uses 3-letter codes (TEB); adsb.lol US airports were converted to the same FAA codes
    by scripts/adsb_combine.py, so one airport -> metro table serves all sources.

  views   docs/data/{destination_months,route_months,airport_metro}.parquet
            -> docs/data/v_*.parquet: one small table per dashboard view (fast loading)

  jets    data/{europe_private_jets,adsb_flights}.parquet (whichever is here)
            -> docs/data/jet_check_{opdi,adsb}.parquet: busiest jet's share per route / home base
            (views show an item only if >= 5 flights a year remain without its busiest jet)

Usage: python3 scripts/build_site_data.py europe adsb inputs model jets views
"""

import shutil
import sys
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
OUT = ROOT / "docs" / "data"


def q(p):
    return "'" + str(p).replace("'", "''") + "'"


def size(p):
    return f"{p.stat().st_size / 1e6:.1f} MB"


def europe(con):
    src = DATA / "europe_private_jets.parquet"
    out = OUT / "europe_flight_months.parquet"
    con.execute(f"""
      COPY (
        WITH f AS (SELECT * FROM read_parquet({q(src)})),
        days AS (SELECT date_trunc('month', date) AS m, count(DISTINCT date) AS days_with_data FROM f GROUP BY 1)
        SELECT CAST(date_trunc('month', date) AS DATE) AS month_start, d.days_with_data,
          route_origin AS origin_code, arrival_airport AS dest_code, home_base_estimated AS home_code,
          is_technical_stop, count(*) AS flights
        FROM f JOIN days d ON d.m = date_trunc('month', f.date)
        GROUP BY ALL
      ) TO {q(out)} (FORMAT parquet, COMPRESSION zstd)""")
    print("europe:", out.relative_to(ROOT), size(out))


def adsb(con):
    src = DATA / "adsb_flights.parquet"
    out = OUT / "adsb_flight_months.parquet"
    con.execute(f"""
      COPY (
        WITH f AS (SELECT * FROM read_parquet({q(src)})),
        days AS (SELECT date_trunc('month', day) AS m, count(DISTINCT day) AS days_with_data FROM f GROUP BY 1)
        SELECT CAST(date_trunc('month', day) AS DATE) AS month_start, d.days_with_data,
          origin_region, origin_code, arr_region AS dest_region, arr_code AS dest_code,
          home_region, home_code, is_technical_stop, count(*) AS flights
        FROM f JOIN days d ON d.m = date_trunc('month', f.day)
        GROUP BY ALL
      ) TO {q(out)} (FORMAT parquet, COMPRESSION zstd)""")
    print("adsb:", out.relative_to(ROOT), size(out))
    market(con)


def market(con):
    """Market size, the same source and rule for both regions: adsb.lol private jet trips that start
    in the region over the latest 365 days. A trip is counted once: the leg into a refuelling stop is
    left out and the onward leg carries the real start (origin_region); duplicates are already removed."""
    src = DATA / "adsb_flights.parquet"
    out = OUT / "v_market.parquet"
    con.execute(f"""
      COPY (
        WITH f AS (SELECT * FROM read_parquet({q(src)})),
        w AS (SELECT max(day) AS last_day FROM f)
        SELECT origin_region AS region, count(*) AS flights_per_year,
          min(day) AS first_day, any_value(w.last_day) AS last_day
        FROM f, w
        WHERE day > w.last_day - 365 AND origin_region IN ('US', 'Europe') AND NOT coalesce(is_technical_stop, false)
        GROUP BY 1
      ) TO {q(out)} (FORMAT parquet)""")
    print("market:", out.relative_to(ROOT), con.execute(f"SELECT region, flights_per_year FROM {q(out)}").fetchall())


def inputs(con):
    for name in ("airports", "countries", "faa_business_jets"):
        shutil.copy(DATA / f"{name}.parquet", OUT / f"{name}.parquet")
        print("inputs:", f"docs/data/{name}.parquet", size(OUT / f"{name}.parquet"))


def model(con):
    a = OUT / "airports.parquet"
    c = OUT / "countries.parquet"
    faa = OUT / "faa_business_jets.parquet"
    eu = OUT / "europe_flight_months.parquet"
    ad = OUT / "adsb_flight_months.parquet"
    has_adsb = ad.exists()
    adsb_rows = f"SELECT * FROM read_parquet({q(ad)})" if has_adsb else (
        "SELECT NULL::DATE AS month_start, NULL::BIGINT AS days_with_data, NULL AS origin_region, NULL AS origin_code, "
        "NULL AS dest_region, NULL AS dest_code, NULL AS home_region, NULL AS home_code, NULL::BOOLEAN AS is_technical_stop, "
        "NULL::BIGINT AS flights WHERE false")
    con.execute(f"CREATE OR REPLACE VIEW adsb_m AS {adsb_rows}")
    con.execute(f"CREATE OR REPLACE VIEW eu_m AS SELECT * FROM read_parquet({q(eu)})")

    # ---- airport -> metro area (one table for every source) ----
    # Not in filters/metro_areas.csv: within 25 km of a listed airport -> its metro area;
    # busy (500+ arrivals a year in Europe, 3,000+ in the US) -> own business metro area;
    # within 50 km -> nearest metro area; else left out (metro_area null).
    con.execute(f"""
      CREATE OR REPLACE TABLE airport_metro AS
      WITH m AS (
        SELECT region, airport_code, metro_area, metro_type
        FROM read_csv({q(ROOT / 'filters' / 'metro_areas.csv')}, header = true, all_varchar = true)
      ),
      a AS (SELECT * FROM read_parquet({q(a)})),
      c AS (SELECT code, name FROM read_parquet({q(c)})),
      eu_codes AS (
        SELECT dest_code AS code FROM eu_m UNION SELECT origin_code FROM eu_m UNION SELECT home_code FROM eu_m
        UNION SELECT origin_code FROM adsb_m WHERE origin_region = 'Europe'
        UNION SELECT dest_code FROM adsb_m WHERE dest_region = 'Europe'
        UNION SELECT home_code FROM adsb_m WHERE home_region = 'Europe'
      ),
      eu_traffic AS (
        SELECT dest_code AS code, sum(flights) / 4.0 AS per_year FROM eu_m
        WHERE dest_code IS NOT NULL AND NOT is_technical_stop AND year(month_start) BETWEEN 2022 AND 2025 GROUP BY 1
      ),
      eu AS (
        SELECT 'Europe' AS region, e.code AS airport_code, a.name AS airport_name,
          coalesce(nullif(trim(regexp_replace(split_part(a.municipality, ',', 1), '\\s*\\(.*\\)$', '')), ''), a.name) AS city,
          c.name AS place, a.latitude_deg AS lat, a.longitude_deg AS lon, coalesce(t.per_year, 0) AS per_year
        FROM eu_codes e JOIN a ON a.ident = e.code LEFT JOIN c ON c.code = a.iso_country
        LEFT JOIN eu_traffic t ON t.code = e.code
        WHERE e.code IS NOT NULL
      ),
      faa_codes AS (
        SELECT airport_key AS code, any_value(airport_name) AS faa_name, any_value(city) AS city, any_value(state) AS state,
          coalesce(sum(arrivals) FILTER (WHERE year(month) BETWEEN 2022 AND 2025 AND user_class <> 'Military'), 0) / 4.0 AS per_year
        FROM read_parquet({q(faa)}) WHERE is_us GROUP BY 1
      ),
      adsb_us AS (
        SELECT DISTINCT code FROM (
          SELECT origin_code AS code FROM adsb_m WHERE origin_region = 'US'
          UNION ALL SELECT dest_code FROM adsb_m WHERE dest_region = 'US'
          UNION ALL SELECT home_code FROM adsb_m WHERE home_region = 'US')
        WHERE code IS NOT NULL AND code NOT IN (SELECT code FROM faa_codes)
      ),
      us_codes AS (
        SELECT * FROM faa_codes
        UNION ALL
        SELECT u.code, any_value(a.name), any_value(a.municipality), any_value(substr(a.iso_region, 4)), 0
        FROM adsb_us u JOIN a ON a.iso_country IN ('US', 'PR', 'VI', 'GU', 'AS', 'MP') AND a.local_code = u.code
        GROUP BY u.code
      ),
      us_geo AS (
        SELECT DISTINCT ON (u.code) u.code, a.name, a.latitude_deg AS lat, a.longitude_deg AS lon
        FROM us_codes u LEFT JOIN a
          ON a.iso_country IN ('US', 'PR', 'VI', 'GU', 'AS', 'MP')
         AND (a.local_code = u.code OR a.iata_code = u.code OR a.gps_code = 'K' || u.code)
        ORDER BY u.code, (a.local_code = u.code) DESC NULLS LAST, (a.type = 'large_airport') DESC
      ),
      us AS (
        SELECT 'US' AS region, u.code AS airport_code, coalesce(g.name, u.faa_name) AS airport_name,
          coalesce(u.city, u.faa_name) AS city, u.state AS place, g.lat, g.lon, u.per_year
        FROM us_codes u LEFT JOIN us_geo g USING (code)
      ),
      x AS (
        SELECT x.*, m.metro_area AS listed_metro, m.metro_type AS listed_type
        FROM (SELECT * FROM eu UNION ALL SELECT * FROM us) x
        LEFT JOIN m ON m.region = x.region AND m.airport_code = x.airport_code
      ),
      listed AS (SELECT region, lat, lon, listed_metro, listed_type FROM x WHERE listed_metro IS NOT NULL AND lat IS NOT NULL),
      nearest AS (
        SELECT DISTINCT ON (u.region, u.airport_code) u.region, u.airport_code,
          l.listed_metro AS near_metro, l.listed_type AS near_type,
          6371 * 2 * asin(sqrt(pow(sin(radians(l.lat - u.lat) / 2), 2)
            + cos(radians(u.lat)) * cos(radians(l.lat)) * pow(sin(radians(l.lon - u.lon) / 2), 2))) AS km
        FROM x u JOIN listed l ON l.region = u.region
        WHERE u.listed_metro IS NULL AND u.lat IS NOT NULL
        ORDER BY u.region, u.airport_code, km
      ),
      both_regions AS (
        SELECT x.region, x.airport_code, x.airport_name, x.city, x.place, x.lat, x.lon, x.per_year,
          CASE
            WHEN x.listed_metro IS NOT NULL THEN x.listed_metro
            WHEN n.km <= 25 THEN n.near_metro
            WHEN x.per_year >= CASE WHEN x.region = 'US' THEN 3000 ELSE 500 END
              THEN CASE WHEN x.region = 'US' THEN x.city || ', ' || x.place ELSE x.city END
            WHEN n.km <= 50 THEN n.near_metro
          END AS metro_area,
          CASE
            WHEN x.listed_metro IS NOT NULL THEN x.listed_type
            WHEN n.km <= 25 THEN n.near_type
            WHEN x.per_year >= CASE WHEN x.region = 'US' THEN 3000 ELSE 500 END THEN 'business'
            WHEN n.km <= 50 THEN n.near_type
          END AS metro_type,
          x.listed_metro IS NOT NULL AS in_metro_file
        FROM x LEFT JOIN nearest n ON n.region = x.region AND n.airport_code = x.airport_code
      )
      SELECT *,
        coalesce(avg(lat) FILTER (WHERE in_metro_file) OVER (PARTITION BY region, metro_area),
                 avg(lat) OVER (PARTITION BY region, metro_area)) AS metro_lat,
        coalesce(avg(lon) FILTER (WHERE in_metro_file) OVER (PARTITION BY region, metro_area),
                 avg(lon) OVER (PARTITION BY region, metro_area)) AS metro_lon,
        mode(place) OVER (PARTITION BY region, metro_area) AS metro_place
      FROM both_regions""")
    con.execute(f"COPY airport_metro TO {q(OUT / 'airport_metro.parquet')} (FORMAT parquet, COMPRESSION zstd)")

    # ---- arrivals per destination airport and month: Europe = OPDI only, US = FAA only ----
    con.execute(f"""
      COPY (
        WITH eu AS (
          SELECT 'Europe' AS region, dest_code AS airport_code, month_start AS month, any_value(days_with_data) AS days_with_data,
            sum(flights) AS arrival_count
          FROM eu_m WHERE dest_code IS NOT NULL AND NOT is_technical_stop GROUP BY ALL
        ),
        us AS (
          SELECT 'US' AS region, airport_key AS airport_code, CAST(month AS DATE) AS month, NULL::BIGINT AS days_with_data,
            sum(arrivals) AS arrival_count
          FROM read_parquet({q(faa)}) WHERE is_us AND user_class <> 'Military' GROUP BY ALL
        ),
        x AS (SELECT * FROM eu UNION ALL SELECT * FROM us),
        latest AS (SELECT region, max(month) AS latest_month FROM x GROUP BY 1)
        SELECT x.region, x.airport_code, x.month AS month_start, year(x.month) AS year_num, month(x.month) AS month_num,
          x.arrival_count, day(last_day(x.month)) AS days_in_month,
          coalesce(x.days_with_data, day(last_day(x.month))) AS days_with_data,
          x.arrival_count * day(last_day(x.month)) / coalesce(x.days_with_data, day(last_day(x.month))) AS arrival_count_adjusted,
          l.latest_month, month(x.month) <= month(l.latest_month) AS in_ytd_window
        FROM x JOIN latest l USING (region)
      ) TO {q(OUT / 'destination_months.parquet')} (FORMAT parquet, COMPRESSION zstd)""")

    # ---- flights between airports per month: routes and home bases (OPDI + adsb.lol, never mixed) ----
    # route_set: Europe (OPDI), US (adsb.lol, US -> US), US-Europe (adsb.lol, US -> Europe),
    # Europe-US (adsb.lol, Europe -> US), Other (the rest of adsb.lol).
    # typical_weight turns flights into "per year": OPDI averages 2022-2025 (1/4 a year);
    # adsb.lol uses its latest 12 months (weight 1). Other months get weight 0.
    con.execute(f"""
      COPY (
        WITH adsb_latest AS (SELECT max(month_start) AS last_m FROM adsb_m),
        r AS (
          SELECT 'OPDI' AS source, 'Europe' AS route_set, month_start, days_with_data,
            'Europe' AS origin_region, origin_code, 'Europe' AS dest_region, dest_code, 'Europe' AS home_region, home_code,
            is_technical_stop, flights,
            CASE WHEN year(month_start) BETWEEN 2022 AND 2025 THEN 0.25 ELSE 0 END AS typical_weight
          FROM eu_m
          UNION ALL
          SELECT 'adsb', CASE
              WHEN origin_region = 'US' AND dest_region = 'US' THEN 'US'
              WHEN origin_region = 'US' AND dest_region = 'Europe' THEN 'US-Europe'
              WHEN origin_region = 'Europe' AND dest_region = 'US' THEN 'Europe-US'
              ELSE 'Other' END,
            month_start, days_with_data, origin_region, origin_code, dest_region, dest_code, home_region, home_code,
            is_technical_stop, flights,
            CASE WHEN month_start > (SELECT last_m FROM adsb_latest) - INTERVAL 12 MONTH THEN 1 ELSE 0 END
          FROM adsb_m
        )
        SELECT source, route_set, month_start, year(month_start) AS year_num, month(month_start) AS month_num,
          origin_region, origin_code, dest_region, dest_code, home_region, home_code, is_technical_stop,
          sum(flights) AS flights,
          sum(flights) * day(last_day(month_start)) / any_value(days_with_data) AS flights_adjusted,
          any_value(typical_weight) AS typical_weight
        FROM r
        GROUP BY source, route_set, month_start, origin_region, origin_code, dest_region, dest_code,
          home_region, home_code, is_technical_stop
      ) TO {q(OUT / 'route_months.parquet')} (FORMAT parquet, COMPRESSION zstd)""")
    for n in ("airport_metro", "destination_months", "route_months"):
        print("model:", f"docs/data/{n}.parquet", size(OUT / f"{n}.parquet"))


# Minimum-evidence rule for routes and "where clients come from" views: an item (a route, an origin
# country or state, a home base) is shown only if, after removing the single jet with the most
# flights on it, at least MIN_OTHER_FLIGHTS flights a year remain. One busy jet alone is not a pattern.
MIN_OTHER_FLIGHTS = 5


def jets(con):
    """For every item the views can show, the share of its flights flown by its busiest jet.
    Needs the flight files with one row per flight (data/), so each source's table is rebuilt only
    when its flight file is here (OPDI: monthly job; adsb.lol: daily job); otherwise the last
    docs/data/jet_check_*.parquet is kept. Same flights as the views: refuelling stops left out,
    typical window only (OPDI 2022-2025, adsb.lol latest 12 months)."""
    am = q(OUT / "airport_metro.parquet")
    eu, ad = DATA / "europe_private_jets.parquet", DATA / "adsb_flights.parquet"
    sources = {}
    if eu.exists():
        sources["opdi"] = f"""
          SELECT icao24 AS jet, 'Europe' AS route_set, 'Europe' AS home_region,
            'Europe' AS o_reg, route_origin AS o_code, 'Europe' AS d_reg, arrival_airport AS d_code, 'Europe' AS h_reg, home_base_estimated AS h_code
          FROM read_parquet({q(eu)}) WHERE NOT is_technical_stop AND year(date) BETWEEN 2022 AND 2025"""
    if ad.exists():
        sources["adsb"] = f"""
          SELECT hex AS jet, CASE
              WHEN origin_region = 'US' AND arr_region = 'US' THEN 'US'
              WHEN origin_region = 'US' AND arr_region = 'Europe' THEN 'US-Europe'
              WHEN origin_region = 'Europe' AND arr_region = 'US' THEN 'Europe-US' END AS route_set,
            home_region, origin_region AS o_reg, origin_code AS o_code, arr_region AS d_reg, arr_code AS d_code, home_region AS h_reg, home_code AS h_code
          FROM read_parquet({q(ad)})
          WHERE NOT coalesce(is_technical_stop, false)
            AND date_trunc('month', day) > (SELECT max(date_trunc('month', day)) FROM read_parquet({q(ad)})) - INTERVAL 12 MONTH"""
    for name, sql in sources.items():
        out = OUT / f"jet_check_{name}.parquet"
        con.execute(f"""
          COPY (
            WITH am AS (SELECT * FROM read_parquet({am}) WHERE metro_area IS NOT NULL),
            f AS ({sql}),
            x AS (
              SELECT f.jet, f.route_set, f.home_region, o.metro_area AS om, o.place AS op, d.metro_area AS dm, h.metro_area AS hm
              FROM f
              LEFT JOIN am o ON o.region = f.o_reg AND o.airport_code = f.o_code
              LEFT JOIN am d ON d.region = f.d_reg AND d.airport_code = f.d_code
              LEFT JOIN am h ON h.region = f.h_reg AND h.airport_code = f.h_code
              WHERE f.route_set IS NOT NULL),
            -- each item once for all jets ('ALL') and once per home region (client tabs filter on it)
            hr AS (SELECT * FROM (VALUES ('ALL'), ('Europe'), ('US')) t(hr)),
            items AS (
              SELECT x.jet, x.route_set, hr.hr, 'route' AS kind, om AS k1, dm AS k2 FROM x, hr
                WHERE om IS NOT NULL AND dm IS NOT NULL AND om <> dm AND (hr.hr = 'ALL' OR hr.hr = x.home_region)
              UNION ALL
              SELECT x.jet, x.route_set, 'ALL', 'origin_place', op, dm FROM x WHERE op IS NOT NULL AND dm IS NOT NULL
              UNION ALL
              SELECT x.jet, x.route_set, hr.hr, 'home', hm, '' FROM x, hr
                WHERE hm IS NOT NULL AND (hr.hr = 'ALL' OR hr.hr = x.home_region)
              UNION ALL
              SELECT x.jet, x.route_set, hr.hr, 'start', om, '' FROM x, hr
                WHERE om IS NOT NULL AND (hr.hr = 'ALL' OR hr.hr = x.home_region)),
            per_jet AS (SELECT route_set, hr, kind, k1, k2, jet, count(*) AS n FROM items GROUP BY ALL)
            SELECT route_set, hr, kind, k1, k2, sum(n) AS flights, max(n) AS top_jet_flights, count(*) AS jets,
              max(n) / sum(n) AS top_jet_share
            FROM per_jet GROUP BY route_set, hr, kind, k1, k2
          ) TO {q(out)} (FORMAT parquet, COMPRESSION zstd)""")
        print("jets:", out.relative_to(ROOT), size(out))
    for name in ("opdi", "adsb"):
        if name not in sources:
            print(f"jets: no flight file for {name}, keeping docs/data/jet_check_{name}.parquet")


def views(con):
    """Small, pre-computed tables, one per dashboard view, so the site loads fast.
    Same rules as the Malloy model (travel.malloy): typical = 2022-2025 average (OPDI, FAA)
    or the latest 12 months (adsb.lol); routes use visits only, known airports, and different
    origin and destination metro areas."""
    D = lambda n: q(OUT / f"{n}.parquet")
    con.execute(f"""
      CREATE OR REPLACE TEMP VIEW am AS SELECT * FROM read_parquet({D('airport_metro')}) WHERE metro_area IS NOT NULL;
      CREATE OR REPLACE TEMP VIEW dm AS
        SELECT d.*, a.metro_area AS metro, a.metro_type AS kind, a.metro_place AS country, a.metro_lat AS lat, a.metro_lon AS lon
        FROM read_parquet({D('destination_months')}) d JOIN am a ON a.region = d.region AND a.airport_code = d.airport_code;
      CREATE OR REPLACE TEMP VIEW rt AS
        SELECT rm.*, rm.flights_adjusted * rm.typical_weight AS typ,
          CASE rm.route_set WHEN 'Europe' THEN 'Europe' WHEN 'US' THEN 'US' END AS region,
          o.metro_area AS origin_metro, o.place AS origin_place, o.metro_lat AS olat, o.metro_lon AS olon,
          d.metro_area AS dest_metro, d.metro_type AS dest_kind,
          h.metro_area AS home_metro, h.metro_place AS home_country, h.metro_lat AS hlat, h.metro_lon AS hlon
        FROM read_parquet({D('route_months')}) rm
        LEFT JOIN am o ON o.region = rm.origin_region AND o.airport_code = rm.origin_code
        LEFT JOIN am d ON d.region = rm.dest_region AND d.airport_code = rm.dest_code
        LEFT JOIN am h ON h.region = rm.home_region AND h.airport_code = rm.home_code
        WHERE NOT rm.is_technical_stop;
    """)
    checks = [OUT / f"jet_check_{n}.parquet" for n in ("opdi", "adsb") if (OUT / f"jet_check_{n}.parquet").exists()]
    if len(checks) < 2:
        print("views: WARNING jet_check files missing, the one-jet rule is not applied to the missing source")
    con.execute("CREATE OR REPLACE TEMP TABLE jc AS " + (" UNION ALL ".join(f"SELECT * FROM read_parquet({q(c)})" for c in checks) if checks
        else "SELECT NULL AS route_set, NULL AS hr, NULL AS kind, NULL AS k1, NULL AS k2, NULL::DOUBLE AS top_jet_share WHERE false"))
    # keep an item when its flights a year, minus its busiest jet's share, are at least MIN_OTHER_FLIGHTS
    keep = lambda flights, share: f"({flights}) * (1 - coalesce({share}, 0)) >= {MIN_OTHER_FLIGHTS}"
    rs = lambda tab: f"CASE {tab} WHEN 'eu' THEN 'Europe' WHEN 'us' THEN 'US' WHEN 'us_eu' THEN 'US-Europe' WHEN 'eu_us' THEN 'Europe-US' END"
    hrf = lambda tab: f"CASE {tab} WHEN 'us_eu' THEN 'US' WHEN 'eu_us' THEN 'Europe' ELSE 'ALL' END"
    # destinations: months + one info row per metro
    con.execute(f"""
      COPY (
        SELECT region, metro, month_num,
          sum(arrival_count_adjusted) FILTER (WHERE year_num BETWEEN 2022 AND 2025) / 4 AS typical_arrivals
        FROM dm GROUP BY ALL
      ) TO {D('v_dest_months')} (FORMAT parquet)""")
    con.execute(f"""
      COPY (
        WITH y AS (
          SELECT region, metro, any_value(kind) AS kind, any_value(country) AS country, any_value(lat) AS lat, any_value(lon) AS lon,
            sum(arrival_count_adjusted) FILTER (WHERE year_num BETWEEN 2022 AND 2025) / 4 AS typical_arrivals,
            sum(arrival_count_adjusted) FILTER (WHERE year_num = 2024) AS arrivals_2024,
            sum(arrival_count_adjusted) FILTER (WHERE year_num = 2025) AS arrivals_2025,
            sum(arrival_count_adjusted) FILTER (WHERE year_num = 2026 AND in_ytd_window) AS arrivals_2026_so_far,
            sum(arrival_count_adjusted) FILTER (WHERE year_num = 2025 AND in_ytd_window) AS arrivals_2025_same_months
          FROM dm GROUP BY region, metro),
        cov AS (
          -- all arrivals at the destination in the routes source, including unknown origins
          SELECT CASE WHEN source = 'OPDI' THEN 'Europe' WHEN dest_region = 'US' THEN 'US' END AS region, dest_metro AS metro,
            sum(flights) FILTER (WHERE origin_code IS NOT NULL) / nullif(sum(flights), 0) AS known_origin_share
          FROM rt WHERE dest_metro IS NOT NULL AND (source = 'OPDI' OR dest_region = 'US') GROUP BY ALL)
        SELECT y.*, (arrivals_2025 - arrivals_2024) / nullif(arrivals_2024, 0) AS growth_2024_2025,
          (arrivals_2026_so_far - arrivals_2025_same_months) / nullif(arrivals_2025_same_months, 0) AS growth_2026_so_far,
          CASE WHEN kind = 'leisure' THEN row_number() OVER (PARTITION BY region, kind = 'leisure' ORDER BY typical_arrivals DESC NULLS LAST) END AS leisure_rank,
          cov.known_origin_share
        FROM y LEFT JOIN cov USING (region, metro)
      ) TO {D('v_dest_info')} (FORMAT parquet)""")
    con.execute(f"""
      COPY (
        WITH t AS (
          SELECT region, dest_metro AS metro, origin_place AS origin_country, sum(typ) AS typical_flights
          FROM rt WHERE region IS NOT NULL AND dest_metro IS NOT NULL AND origin_place IS NOT NULL GROUP BY region, dest_metro, origin_place)
        SELECT t.* FROM t LEFT JOIN jc ON jc.route_set = t.region AND jc.hr = 'ALL' AND jc.kind = 'origin_place'
          AND jc.k1 = t.origin_country AND jc.k2 = t.metro
        WHERE {keep('t.typical_flights', 'jc.top_jet_share')}
        QUALIFY row_number() OVER (PARTITION BY t.region, t.metro ORDER BY t.typical_flights DESC) <= 8
      ) TO {D('v_dest_origins')} (FORMAT parquet)""")

    # routes with their peak month: destination pages (top 8) and the four client tabs (top 10)
    con.execute("""
      CREATE OR REPLACE TEMP TABLE routes_m AS
      SELECT CASE route_set WHEN 'Europe' THEN 'eu' WHEN 'US' THEN 'us' WHEN 'US-Europe' THEN 'us_eu' WHEN 'Europe-US' THEN 'eu_us' END AS tab,
        region, route_set, home_region, origin_metro, dest_metro, dest_kind, month_num, sum(typ) AS typ
      FROM rt
      WHERE origin_metro IS NOT NULL AND dest_metro IS NOT NULL AND origin_metro <> dest_metro
      GROUP BY ALL""")
    con.execute(f"""
      COPY (
        WITH r AS (SELECT region, dest_metro, origin_metro, month_num, sum(typ) AS typ FROM routes_m WHERE region IS NOT NULL GROUP BY ALL),
        t AS (SELECT region, dest_metro, origin_metro, sum(typ) AS typical_flights, arg_max(month_num, typ) AS peak_month FROM r GROUP BY ALL)
        SELECT t.region, t.dest_metro AS metro, t.origin_metro, t.typical_flights, t.peak_month FROM t
        LEFT JOIN jc ON jc.route_set = t.region AND jc.hr = 'ALL' AND jc.kind = 'route' AND jc.k1 = t.origin_metro AND jc.k2 = t.dest_metro
        WHERE {keep('t.typical_flights', 'jc.top_jet_share')}
        QUALIFY row_number() OVER (PARTITION BY t.region, t.dest_metro ORDER BY t.typical_flights DESC) <= 8
      ) TO {D('v_dest_routes')} (FORMAT parquet)""")
    # Client tabs. eu / us: all flights in the region. us_eu: US-based jets flying direct to Europe;
    # eu_us: Europe-based jets flying direct to the US (so Americans flying home are not "Europeans").
    tab_filter = """((tab IN ('eu', 'us')) OR (tab = 'us_eu' AND home_region = 'US') OR (tab = 'eu_us' AND home_region = 'Europe'))"""
    con.execute(f"""
      COPY (
        WITH r AS (SELECT tab, origin_metro, dest_metro, month_num, sum(typ) AS typ FROM routes_m
                   WHERE tab IS NOT NULL AND dest_kind = 'leisure' AND {tab_filter} GROUP BY ALL),
        t AS (SELECT tab, origin_metro, dest_metro AS destination_metro, sum(typ) AS typical_flights, arg_max(month_num, typ) AS peak_month FROM r GROUP BY ALL)
        SELECT t.*, row_number() OVER (PARTITION BY t.tab ORDER BY t.typical_flights DESC) AS rank FROM t
        LEFT JOIN jc ON jc.route_set = {rs('t.tab')} AND jc.hr = {hrf('t.tab')} AND jc.kind = 'route'
          AND jc.k1 = t.origin_metro AND jc.k2 = t.destination_metro
        WHERE {keep('t.typical_flights', 'jc.top_jet_share')}
        QUALIFY rank <= 10
      ) TO {D('v_client_routes')} (FORMAT parquet)""")
    con.execute(f"""
      COPY (
        WITH b AS (
          SELECT CASE route_set WHEN 'Europe' THEN 'eu' WHEN 'US' THEN 'us' WHEN 'US-Europe' THEN 'us_eu' WHEN 'Europe-US' THEN 'eu_us' END AS tab, *
          FROM rt),
        x AS (
          -- eu / us / eu_us: where the jets are based; us_eu: where the US trips to Europe start
          SELECT tab, home_metro AS metro, home_country AS country, hlat AS lat, hlon AS lon, typ FROM b
            WHERE tab IN ('eu', 'us') OR (tab = 'eu_us' AND home_region = 'Europe')
          UNION ALL
          SELECT tab, origin_metro, origin_place, olat, olon, typ FROM b WHERE tab = 'us_eu' AND home_region = 'US')
        , t AS (
          SELECT tab, metro, any_value(country) AS country, any_value(lat) AS lat, any_value(lon) AS lon, sum(typ) AS typical_flights
          FROM x WHERE metro IS NOT NULL GROUP BY tab, metro)
        SELECT t.* FROM t
        LEFT JOIN jc ON jc.route_set = {rs('t.tab')} AND jc.hr = {hrf('t.tab')} AND jc.k1 = t.metro AND jc.k2 = ''
          AND jc.kind = CASE WHEN t.tab = 'us_eu' THEN 'start' ELSE 'home' END
        WHERE {keep('t.typical_flights', 'jc.top_jet_share')}
        QUALIFY row_number() OVER (PARTITION BY t.tab ORDER BY t.typical_flights DESC) <= 40
      ) TO {D('v_client_homes')} (FORMAT parquet)""")
    con.execute(f"""
      COPY (
        SELECT region, max(month_start) AS latest_month FROM read_parquet({D('destination_months')}) GROUP BY 1
        UNION ALL
        SELECT 'adsb', max(month_start) FROM read_parquet({D('route_months')}) WHERE source = 'adsb'
        UNION ALL
        SELECT 'adsb_first', min(month_start) FROM read_parquet({D('route_months')}) WHERE source = 'adsb'
      ) TO {D('v_about')} (FORMAT parquet)""")
    for n in ("v_dest_months", "v_dest_info", "v_dest_origins", "v_dest_routes", "v_client_routes", "v_client_homes", "v_about"):
        print("views:", f"docs/data/{n}.parquet", size(OUT / f"{n}.parquet"))


def main(parts):
    OUT.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    con.execute("SET memory_limit = '3GB'")
    for p in parts:
        {"europe": europe, "adsb": adsb, "market": market, "inputs": inputs, "model": model, "jets": jets, "views": views}[p](con)
    big = [p for p in OUT.glob("*.parquet") if p.stat().st_size > 95e6]
    if big:
        sys.exit("files over 95 MB (GitHub Pages limit is 100 MB): " + ", ".join(p.name for p in big))


if __name__ == "__main__":
    main(sys.argv[1:] or ["europe", "adsb", "inputs", "model", "jets", "views"])
