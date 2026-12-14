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
            -> docs/data/adsb_flight_months.parquet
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

Usage: python3 scripts/build_site_data.py europe adsb inputs model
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


def main(parts):
    OUT.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    con.execute("SET memory_limit = '3GB'")
    for p in parts:
        {"europe": europe, "adsb": adsb, "inputs": inputs, "model": model}[p](con)
    big = [p for p in OUT.glob("*.parquet") if p.stat().st_size > 95e6]
    if big:
        sys.exit("files over 95 MB (GitHub Pages limit is 100 MB): " + ", ".join(p.name for p in big))


if __name__ == "__main__":
    main(sys.argv[1:] or ["europe", "adsb", "inputs", "model"])
