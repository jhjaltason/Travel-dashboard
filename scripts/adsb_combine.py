"""Combine adsb.lol day files (scripts/adsb_day.py) into data/adsb_flights.parquet.

Data quality rules applied here (each prints its effect):
  1. one release per day     - every day file must come from exactly one release
  2. midnight stitching      - a flight still airborne at the end of day D and one airborne
                               at the start of day D+1 (same aircraft, <= 30 min apart)
                               become one flight
  3. de-duplication          - one row per aircraft, departure minute, departure and
                               arrival airport (backfill + daily job never double count)
  4. same airport            - flights that land where they took off are dropped
                               (same METRO AREA is dropped later, in the model)
  5. technical stops         - an arrival is a stop on the way, not a visit, when the same
                               aircraft departs again from that airport within 3 hours AND
                               the stop is on the way (origin -> stop -> next destination at
                               most 25% longer than direct); route_origin carries the origin
                               from before the stop
  6. airport codes           - US airports get their FAA code (KTEB -> TEB) so they match
                               the FAA data and filters/metro_areas.csv; European airports
                               keep their ICAO code, as in OPDI
Home base: the same rolling 12-month method as Europe (scripts/build_europe.py): the
airport the aircraft visited most in the flight's month and the 11 months before, never
the airport this flight arrives at.

Usage: python3 scripts/adsb_combine.py <dir with adsb_*.parquet> data/airports.parquet data/adsb_flights.parquet
"""

import sys

import duckdb
from pathlib import Path

CHANGES = Path(__file__).resolve().parent.parent / 'filters' / 'faa_code_changes.csv'


def main(day_dir, airports, out):
    con = duckdb.connect()
    con.execute("SET preserve_insertion_order = false")
    con.execute(f"CREATE TABLE raw AS SELECT * FROM read_parquet('{day_dir}/adsb_*.parquet', union_by_name = true)")
    n_raw, days = con.execute("SELECT count(*), count(DISTINCT day) FROM raw").fetchone()
    multi = con.execute("SELECT count(*) FROM (SELECT day FROM raw GROUP BY day HAVING count(DISTINCT release) > 1)").fetchone()[0]
    print(f"read {n_raw:,} flight pieces from {days} days")
    print(f"rule 1, one release per day: {multi} days with more than one release" + (" -> FAILED" if multi else " (ok)"))
    if multi:
        sys.exit(1)

    # 2. stitch across midnight
    con.execute("""
      CREATE TABLE seq AS
      SELECT *, row_number() OVER (ORDER BY hex, dep_time) AS rid,
        lead(open_start) OVER w AS n_open_start, lead(day) OVER w AS n_day, lead(dep_time) OVER w AS n_dep,
        lead(arr_airport) OVER w AS n_arr_airport, lead(arr_time) OVER w AS n_arr_time, lead(arr_low) OVER w AS n_arr_low,
        lead(open_end) OVER w AS n_open_end
      FROM raw WINDOW w AS (PARTITION BY hex ORDER BY dep_time)""")
    con.execute("""
      CREATE TABLE st AS
      WITH m AS (
        SELECT *, open_end AND n_open_start AND n_day = day + 1
               AND n_dep BETWEEN arr_time - INTERVAL 5 MINUTE AND arr_time + INTERVAL 30 MINUTE AS joins_next
        FROM seq)
      SELECT * EXCLUDE (joins_next, absorbed) FROM (
        SELECT day, hex, registration, typecode, dep_airport, dep_time,
          CASE WHEN joins_next THEN n_arr_airport ELSE arr_airport END AS arr_airport,
          CASE WHEN joins_next THEN n_arr_time ELSE arr_time END AS arr_time,
          dep_low, CASE WHEN joins_next THEN n_arr_low ELSE arr_low END AS arr_low,
          joins_next AS stitched, joins_next,
          coalesce(lag(joins_next) OVER (PARTITION BY hex ORDER BY dep_time), false) AS absorbed
        FROM m)
      WHERE NOT absorbed""")
    n_st = con.execute("SELECT count(*) FILTER (WHERE stitched) FROM st").fetchone()[0]
    print(f"rule 2, midnight stitching: {n_st:,} flights joined across midnight ({n_raw - con.execute('SELECT count(*) FROM st').fetchone()[0]:,} pieces absorbed)")

    # 3. de-duplicate
    before = con.execute("SELECT count(*) FROM st").fetchone()[0]
    con.execute("""CREATE TABLE dd AS SELECT DISTINCT ON (hex, date_trunc('minute', dep_time), dep_airport, arr_airport) *
                   FROM st ORDER BY hex, date_trunc('minute', dep_time), dep_airport, arr_airport, stitched DESC""")
    after = con.execute("SELECT count(*) FROM dd").fetchone()[0]
    print(f"rule 3, de-duplication: {before - after:,} duplicate flights removed")

    # 4. same airport
    same = con.execute("SELECT count(*) FROM dd WHERE dep_airport = arr_airport").fetchone()[0]
    con.execute("DELETE FROM dd WHERE dep_airport = arr_airport")
    print(f"rule 4, same airport: {same:,} flights that landed where they took off removed")

    # 5. technical stops (quick turn AND on the way) and route origin
    con.execute(f"CREATE TABLE xy AS SELECT ident, latitude_deg AS lat, longitude_deg AS lon FROM read_parquet('{airports}')")
    con.execute("""
      CREATE TABLE fl0 AS
      WITH s AS (
        SELECT *, lead(dep_time) OVER w AS next_dep, lead(dep_airport) OVER w AS next_dep_airport,
          lead(arr_airport) OVER w AS next_arr_airport
        FROM dd WINDOW w AS (PARTITION BY hex ORDER BY dep_time))
      SELECT s.* EXCLUDE (next_dep, next_dep_airport, next_arr_airport),
        arr_airport IS NOT NULL AND next_dep IS NOT NULL
          AND next_dep BETWEEN arr_time - INTERVAL 10 MINUTE AND arr_time + INTERVAL 3 HOUR
          AND coalesce(next_dep_airport, arr_airport) = arr_airport AS quick_turn,
        (12742 * asin(sqrt(pow(sin(radians(t.lat - a.lat) / 2), 2) + cos(radians(a.lat)) * cos(radians(t.lat)) * pow(sin(radians(t.lon - a.lon) / 2), 2)))) AS d_as, (12742 * asin(sqrt(pow(sin(radians(b.lat - t.lat) / 2), 2) + cos(radians(t.lat)) * cos(radians(b.lat)) * pow(sin(radians(b.lon - t.lon) / 2), 2)))) AS d_sb,
        (12742 * asin(sqrt(pow(sin(radians(b.lat - a.lat) / 2), 2) + cos(radians(a.lat)) * cos(radians(b.lat)) * pow(sin(radians(b.lon - a.lon) / 2), 2)))) AS d_ab
      FROM s
      LEFT JOIN xy a ON a.ident = s.dep_airport
      LEFT JOIN xy t ON t.ident = s.arr_airport
      LEFT JOIN xy b ON b.ident = s.next_arr_airport""")
    con.execute("""
      CREATE TABLE fl AS
      WITH f AS (SELECT * EXCLUDE (d_as, d_sb, d_ab),
                   quick_turn AND d_ab > 0 AND d_as + d_sb <= 1.25 * d_ab AS is_technical_stop FROM fl0)
      SELECT *,
        CASE WHEN coalesce(lag(is_technical_stop) OVER w, false) AND lag(dep_airport) OVER w IS NOT NULL
                  AND coalesce(dep_airport, lag(arr_airport) OVER w) = lag(arr_airport) OVER w
             THEN lag(dep_airport) OVER w ELSE dep_airport END AS route_origin
      FROM f WINDOW w AS (PARTITION BY hex ORDER BY dep_time)""")
    ts = con.execute("SELECT count(*) FILTER (WHERE quick_turn), count(*) FILTER (WHERE is_technical_stop), count(*) FILTER (WHERE arr_airport IS NOT NULL) FROM fl").fetchone()
    print(f"rule 5, technical stops: {ts[1]:,} of {ts[2]:,} arrivals ({100 * ts[1] / max(1, ts[2]):.1f}%) are stops on the way "
          f"(the plain 3-hour rule would flag {ts[0]:,} = {100 * ts[0] / max(1, ts[2]):.1f}%, mostly drop-offs)")

    # home base, rolling 12 months
    con.execute("""
      CREATE TABLE visits AS
      SELECT hex, date_trunc('month', day) AS mon, apt, count(*) AS n FROM (
        SELECT hex, day, dep_airport AS apt FROM fl UNION ALL SELECT hex, day, arr_airport FROM fl)
      WHERE apt IS NOT NULL GROUP BY ALL""")
    con.execute("""
      CREATE TABLE top2 AS
      WITH need AS (SELECT DISTINCT hex, date_trunc('month', day) AS mon FROM fl),
      win AS (SELECT need.hex, need.mon, v.apt, sum(v.n) AS n FROM need JOIN visits v
              ON v.hex = need.hex AND v.mon BETWEEN need.mon - INTERVAL 11 MONTH AND need.mon GROUP BY ALL)
      SELECT hex, mon, apt, row_number() OVER (PARTITION BY hex, mon ORDER BY n DESC, apt) AS rk FROM win QUALIFY rk <= 2""")

    # 6. airport codes and regions
    con.execute(f"""
      CREATE TABLE apt AS
      SELECT ident,
        CASE WHEN iso_country IN ('US', 'PR', 'VI', 'GU', 'AS', 'MP') THEN 'US'
             WHEN left(ident, 1) IN ('E', 'L') THEN 'Europe' ELSE 'Other' END AS region,
        CASE WHEN iso_country IN ('US', 'PR', 'VI', 'GU', 'AS', 'MP') AND coalesce(local_code, '') <> ''
             THEN coalesce(ch.old_code, local_code) ELSE ident END AS code
      FROM read_parquet('{airports}')
      -- FAA renamed some airports (PBI -> DJT); the FAA data keeps the old code, so use it here too
      LEFT JOIN read_csv('{CHANGES}', all_varchar = true) ch ON ch.new_code = local_code""")
    con.execute(f"""
      COPY (
        SELECT fl.day, fl.hex, fl.registration, fl.typecode, fl.dep_time, fl.arr_time,
          d.region AS dep_region, d.code AS dep_code,
          a.region AS arr_region, a.code AS arr_code,
          o.region AS origin_region, o.code AS origin_code,
          h.region AS home_region, h.code AS home_code,
          fl.is_technical_stop, fl.quick_turn, fl.stitched
        FROM fl
        LEFT JOIN top2 t1 ON t1.hex = fl.hex AND t1.mon = date_trunc('month', fl.day) AND t1.rk = 1
        LEFT JOIN top2 t2 ON t2.hex = fl.hex AND t2.mon = date_trunc('month', fl.day) AND t2.rk = 2
        LEFT JOIN apt d ON d.ident = fl.dep_airport
        LEFT JOIN apt a ON a.ident = fl.arr_airport
        LEFT JOIN apt o ON o.ident = fl.route_origin
        LEFT JOIN apt h ON h.ident = CASE WHEN t1.apt IS DISTINCT FROM fl.arr_airport THEN t1.apt ELSE t2.apt END
        WHERE fl.dep_airport IS NOT NULL OR fl.arr_airport IS NOT NULL
        ORDER BY fl.day, fl.hex
      ) TO '{out}' (FORMAT parquet, COMPRESSION zstd)""")
    faa = Path(airports).parent / "faa_business_jets.parquet"
    if faa.exists():
        m = con.execute(f"""SELECT count(*) FILTER (WHERE arr_code IN (SELECT DISTINCT airport_key FROM read_parquet('{faa}'))), count(*)
                            FROM '{out}' WHERE arr_region = 'US'""").fetchone()
        print(f"rule 6, airport codes: {100 * m[0] / max(1, m[1]):.1f}% of adsb.lol US arrivals have an FAA code that is in the FAA data")
    n, both = con.execute(f"SELECT count(*), count(*) FILTER (WHERE dep_code IS NOT NULL AND arr_code IS NOT NULL) FROM '{out}'").fetchone()
    print(f"wrote {out}: {n:,} flights, {100 * both / max(1, n):.1f}% with both airports known")


if __name__ == "__main__":
    main(*sys.argv[1:4])
