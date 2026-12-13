"""August 2024 test: top 20 airports by private jet arrivals, and the top 10
origin countries for the top 5. Reads data/ only; writes nothing."""

import duckdb

from private_jets import ROOT, create_private_jet_view

DATA = ROOT / "data"

con = duckdb.connect()
create_private_jet_view(con, str(DATA / "flight_list_202408.parquet"))
con.execute("CREATE TABLE airports AS SELECT * FROM read_parquet(?)", [str(DATA / "airports.parquet")])
con.execute("CREATE TABLE countries AS SELECT * FROM read_parquet(?)", [str(DATA / "countries.parquet")])


def show(title, sql):
    print(f"\n== {title}")
    con.sql(sql).show(max_rows=100, max_width=200)


show("What each signal catches (a flight can match several)", """
  SELECT count(*) AS private_jet_flights,
    count(*) FILTER (sig_typecode) AS typecode,
    count(*) FILTER (sig_tail) AS tail_number_jet_unknown_type,
    count(*) FILTER (sig_operator) AS operator,
    count(*) FILTER (sig_vip_model) AS vip_model,
    count(*) FILTER (sig_operator AND NOT coalesce(sig_typecode, false) AND NOT sig_vip_model) AS only_operator,
    (SELECT count(*) FROM flights WHERE excluded AND (sig_typecode OR sig_tail OR sig_operator OR sig_vip_model)) AS removed_by_exclude_list
  FROM private_jet_flights""")

con.execute("""
  CREATE TABLE arrivals AS
  SELECT f.*, a.name AS airport, a.municipality AS city, c.name AS country,
         o.iso_country AS origin_iso
  FROM private_jet_flights f
  JOIN airports a ON a.ident = f.ades
  LEFT JOIN countries c ON c.code = a.iso_country
  LEFT JOIN airports o ON o.ident = f.adep""")

show("Private jet arrivals with a known arrival airport", """
  SELECT count(*) AS arrivals,
    (SELECT count(*) FROM private_jet_flights) AS all_private_jet_flights FROM arrivals""")

con.execute("""
  CREATE TABLE top20 AS
  SELECT row_number() OVER (ORDER BY count(*) DESC, ades) AS rank,
         ades AS icao, airport, city, country, count(*) AS arrivals
  FROM arrivals GROUP BY ades, airport, city, country
  ORDER BY arrivals DESC, ades LIMIT 20""")
show("Top 20 airports by private jet arrivals, August 2024", "SELECT * FROM top20 ORDER BY rank")

show("Top 10 origin countries for each of the top 5 airports", """
  WITH o AS (
    SELECT t.rank, t.icao, t.city,
      coalesce(c.name, 'unknown origin') AS origin_country,
      count(*) AS arrivals,
      round(100.0 * count(*) / any_value(t.arrivals), 1) AS pct
    FROM arrivals a JOIN top20 t ON t.icao = a.ades AND t.rank <= 5
    LEFT JOIN countries c ON c.code = a.origin_iso
    GROUP BY ALL)
  SELECT rank, icao, city, origin_country, arrivals, pct FROM o
  QUALIFY row_number() OVER (PARTITION BY icao ORDER BY arrivals DESC, origin_country) <= 10
  ORDER BY rank, arrivals DESC, origin_country""")
