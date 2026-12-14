"""Build data/europe_private_jets.parquet from every OPDI month in data/.

One row per private jet flight (filter: scripts/private_jets.py), columns:
  flight_id, date,
  known_origin, known_origin_country   - the real departure airport from OPDI;
                                         empty when OPDI could not tell. Never guessed.
  arrival_airport, arrival_country     - OPDI ades
  icao24, registration, typecode, operator
  home_base_estimated, home_base_estimated_country
      method 1b (notes/step3.md) over a rolling 12 months: the airport the
      aircraft was at most often in the flight's month and the 11 months
      before it, counting the known departure and arrival airports of ALL its
      flights, but never the airport this flight arrives at. Data starts in
      2022-01, so flights in 2022 have a shorter window.
  departed_at, arrived_at - OPDI first_seen / last_seen (UTC)
  quick_turn      - the same jet departs again from the arrival airport within 3 hours
  is_technical_stop - a quick turn that is ON THE WAY: previous origin -> this stop ->
                      next destination is at most 25% longer than flying direct. A stop
                      to refuel, not a visit. Destination counts and routes leave these
                      out. (Quick drop-offs that return or fly elsewhere stay counted.)
  route_origin    - departure airport for routes: when this flight continues after a
                    technical stop, the airport before the stop (A -> stop -> B
                    becomes A -> B); else known_origin.
  registered_in   - country from the registration prefix
                    (filters/registration_prefixes.csv). Where the jet is
                    registered; NOT an origin.

Usage: python3 scripts/build_europe.py
"""

import tempfile

import duckdb

from private_jets import FILTERS, ROOT, create_private_jet_view, sql_literal

DATA = ROOT / "data"


def HAV(a, b, c, d):
    """SQL for the great-circle distance in km between (a, b) and (c, d) (lat, lon columns)."""
    return (f"(12742 * asin(sqrt(pow(sin(radians({c} - {a}) / 2), 2) + cos(radians({a})) * cos(radians({c}))"
            f" * pow(sin(radians({d} - {b}) / 2), 2))))")
OUT = DATA / "europe_private_jets.parquet"

con = duckdb.connect()
con.execute(f"SET temp_directory = {sql_literal(tempfile.gettempdir())}")
# A codespace has ~8 GB and no swap: cap DuckDB so it spills to disk instead of being killed.
con.execute("SET memory_limit = '3GB'")
con.execute("SET threads = 2")
con.execute("SET preserve_insertion_order = false")
create_private_jet_view(con, str(DATA / "flight_list_*.parquet"))
con.execute(f"CREATE TABLE airports AS SELECT ident, iso_country FROM read_parquet({sql_literal(str(DATA / 'airports.parquet'))})")
con.execute(f"CREATE TABLE prefixes AS SELECT * FROM read_csv({sql_literal(str(FILTERS / 'registration_prefixes.csv'))}, all_varchar = true)")

print("1/5 reading all flights once (de-duplicated, with the private jet flag) ...")
con.execute("""
  CREATE TABLE fl AS
  SELECT id AS flight_id, CAST(dof AS DATE) AS date, icao24,
         nullif(adep, 'OOA') AS adep, nullif(ades, 'OOA') AS ades,
         registration, typecode, operator, first_seen, last_seen,
         (coalesce(sig_typecode, false) OR sig_tail OR coalesce(sig_operator, false) OR sig_vip_model)
           AND NOT excluded AS is_private
  FROM flights""")

print("2/5 private jet flights, technical stops ...")
# Every flight of the private jets' aircraft, in time order, to see what each jet did before and next.
con.execute(f"CREATE TABLE apt_xy AS SELECT ident, latitude_deg AS lat, longitude_deg AS lon FROM read_parquet({sql_literal(str(DATA / 'airports.parquet'))})")
con.execute("""
  CREATE TABLE seq AS
  SELECT flight_id, is_private, adep, ades, first_seen, last_seen,
    lead(first_seen) OVER w AS next_dep, lead(adep) OVER w AS next_adep, lead(ades) OVER w AS next_ades,
    lag(adep) OVER w AS prev_adep, lag(ades) OVER w AS prev_ades, lag(last_seen) OVER w AS prev_arr
  FROM fl
  WHERE icao24 IN (SELECT DISTINCT icao24 FROM fl WHERE is_private)
  WINDOW w AS (PARTITION BY icao24 ORDER BY first_seen)""")
# A technical stop = quick turn (next departure from the same airport within 3 hours)
# AND on the way (A -> stop -> B at most 25% longer than A -> B). Quick drop-offs that
# return home or fly elsewhere are real visits and stay counted.
con.execute(f"""
  CREATE TABLE stops AS
  WITH q AS (
    SELECT seq.*,
      ades IS NOT NULL AND next_dep IS NOT NULL
        AND next_dep BETWEEN last_seen - INTERVAL 10 MINUTE AND last_seen + INTERVAL 3 HOUR
        AND coalesce(next_adep, ades) = ades AS quick_turn,
      {HAV('a.lat','a.lon','s.lat','s.lon')} AS d_as, {HAV('s.lat','s.lon','b.lat','b.lon')} AS d_sb,
      {HAV('a.lat','a.lon','b.lat','b.lon')} AS d_ab
    FROM seq
    LEFT JOIN apt_xy a ON a.ident = seq.adep
    LEFT JOIN apt_xy s ON s.ident = seq.ades
    LEFT JOIN apt_xy b ON b.ident = seq.next_ades
    WHERE is_private)
  SELECT flight_id, quick_turn,
    quick_turn AND d_ab > 0 AND d_as + d_sb <= 1.25 * d_ab AS is_technical_stop,
    adep, prev_adep, prev_ades, prev_arr, first_seen
  FROM q""")
# Route origin: when the previous flight was a technical stop at this flight's departure airport,
# the route starts where that previous flight came from.
con.execute("""
  CREATE TABLE stops2 AS
  SELECT s.flight_id, s.quick_turn, s.is_technical_stop,
    CASE WHEN coalesce(lag(s.is_technical_stop) OVER w, false) AND s.prev_adep IS NOT NULL
              AND coalesce(s.adep, s.prev_ades) = s.prev_ades
         THEN s.prev_adep ELSE s.adep END AS route_origin
  FROM stops s JOIN fl USING (flight_id)
  WINDOW w AS (PARTITION BY fl.icao24 ORDER BY s.first_seen)""")
con.execute("DROP TABLE stops; ALTER TABLE stops2 RENAME TO stops")
con.execute("DROP TABLE seq")
con.execute("""CREATE TABLE pj AS SELECT fl.* EXCLUDE (is_private), date_trunc('month', date) AS mon, s.is_technical_stop, s.quick_turn, s.route_origin
  FROM fl JOIN stops s USING (flight_id) WHERE fl.is_private""")

print("3/5 airport visits per aircraft and month (all flights of those aircraft) ...")
con.execute("""
  CREATE TABLE visits AS
  SELECT icao24, date_trunc('month', date) AS mon, apt, count(*) AS n FROM (
    SELECT icao24, date, adep AS apt FROM fl WHERE icao24 IN (SELECT icao24 FROM pj)
    UNION ALL
    SELECT icao24, date, ades FROM fl WHERE icao24 IN (SELECT icao24 FROM pj))
  WHERE apt IN (SELECT ident FROM airports)
  GROUP BY ALL""")
con.execute("DROP TABLE fl")

print("4/5 rolling 12-month top airports per aircraft and month ...")
con.execute("""
  CREATE TABLE top2 AS
  WITH need AS (SELECT DISTINCT icao24, mon FROM pj),
  win AS (
    SELECT need.icao24, need.mon, v.apt, sum(v.n) AS n
    FROM need JOIN visits v
      ON v.icao24 = need.icao24
     AND v.mon BETWEEN need.mon - INTERVAL 11 MONTH AND need.mon
    GROUP BY need.icao24, need.mon, v.apt)
  SELECT icao24, mon, apt, row_number() OVER (PARTITION BY icao24, mon ORDER BY n DESC, apt) AS rk
  FROM win QUALIFY rk <= 2""")

print("5/5 registration countries and writing", OUT.relative_to(ROOT), "...")
con.execute("""
  CREATE TABLE reg AS
  SELECT registration, (
    SELECT iso_country FROM prefixes p WHERE
      CASE WHEN p.prefix = 'N' THEN regexp_full_match(r.registration, 'N[0-9][0-9A-Z]{0,4}')
           WHEN p.prefix LIKE '%-%' THEN starts_with(r.registration, p.prefix)
           ELSE starts_with(r.registration, p.prefix || '-') END
    ORDER BY length(p.prefix) DESC LIMIT 1) AS registered_in
  FROM (SELECT DISTINCT registration FROM pj WHERE registration IS NOT NULL) r""")
con.execute(f"""
  COPY (
    WITH h AS (
      SELECT pj.*, CASE WHEN t1.apt IS DISTINCT FROM pj.ades THEN t1.apt ELSE t2.apt END AS home
      FROM pj
      LEFT JOIN top2 t1 ON t1.icao24 = pj.icao24 AND t1.mon = pj.mon AND t1.rk = 1
      LEFT JOIN top2 t2 ON t2.icao24 = pj.icao24 AND t2.mon = pj.mon AND t2.rk = 2)
    SELECT h.flight_id, h.date,
      h.adep AS known_origin, o.iso_country AS known_origin_country,
      h.ades AS arrival_airport, d.iso_country AS arrival_country,
      h.icao24, h.registration, h.typecode, h.operator,
      h.home AS home_base_estimated, hb.iso_country AS home_base_estimated_country,
      reg.registered_in, h.first_seen AS departed_at, h.last_seen AS arrived_at,
      coalesce(h.is_technical_stop, false) AS is_technical_stop, coalesce(h.quick_turn, false) AS quick_turn, h.route_origin
    FROM h
    LEFT JOIN airports o ON o.ident = h.adep
    LEFT JOIN airports d ON d.ident = h.ades
    LEFT JOIN airports hb ON hb.ident = h.home
    LEFT JOIN reg USING (registration)
    ORDER BY h.date, h.flight_id
  ) TO {sql_literal(str(OUT))} (FORMAT parquet, COMPRESSION zstd)""")
print("done:", OUT.stat().st_size // 1_000_000, "MB")
