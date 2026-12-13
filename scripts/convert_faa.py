"""Convert an FAA TFMSC "Airport" report (an HTML table saved as .xls) to parquet.

Usage: python3 scripts/convert_faa.py [data/TFMSC-Report-99517.xls] [data/faa_business_jets.parquet]

One output row = one month at one airport, for one flight type and user class:
  month, airport_code, airport_name, flight_type, user_class,
  departures, arrivals, operations,
  departure_seats, avg_departure_seats, arrival_seats, avg_arrival_seats,
  airport_key  - one code per airport for the whole period: an airport whose
                 code changed (filters/faa_code_changes.csv, e.g. PBI -> DJT in
                 2026-07) gets its current code in every month
  is_us        - false for foreign airports (FAA lists them by 4-letter ICAO code)
  city, state  - from OurAirports (data/airports.parquet), for US airports
The sums are checked against the report's own "Total:" line.
"""

import csv
import html
import re
import tempfile
import sys
from datetime import date
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
src = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data" / "TFMSC-Report-99517.xls"
out = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "data" / "faa_business_jets.parquet"

CELL = re.compile(r"<td[^>]*>(.*?)</td>", re.S | re.I)
TAG = re.compile(r"<[^>]+>")


def text(cell):
    return html.unescape(TAG.sub("", cell)).replace("\xa0", " ").strip()


def num(s):
    s = s.replace(",", "")
    return int(s) if s else None


rows, footer = [], None
in_body, buf = False, []
with open(src, encoding="utf-8", errors="replace") as f:
    for line in f:
        if not in_body:
            in_body = "</thead>" in line
            continue
        buf.append(line)
        if "</tr>" not in line:
            continue
        cells = [text(c) for c in CELL.findall("".join(buf))]
        buf = []
        if not cells:
            continue
        if cells[0].startswith("Total"):
            footer = [num(c) if re.fullmatch(r"[\d,]+", c) else None for c in cells]
            continue
        if not cells[0].isdigit() or len(cells) != 12:
            continue
        _, mmyyyy, airport, ftype, uclass, dep, arr, ops, dseats, avg_d, aseats, avg_a = cells
        mm, yyyy = mmyyyy.split("/")
        code, _, name = airport.partition(" - ")
        rows.append((date(int(yyyy), int(mm), 1), code.strip(), name.strip(), ftype, uclass,
                     num(dep), num(arr), num(ops), num(dseats), num(avg_d), num(aseats), num(avg_a)))

# Loading through a CSV file is much faster than inserting 650,000 rows one by one.
tmp = tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, newline="", encoding="utf-8")
with tmp:
    csv.writer(tmp).writerows(rows)
con = duckdb.connect()
con.execute(f"""CREATE TABLE faa AS SELECT * FROM read_csv('{tmp.name}', header = false, columns = {{
  'month': 'DATE', 'airport_code': 'VARCHAR', 'airport_name': 'VARCHAR',
  'flight_type': 'VARCHAR', 'user_class': 'VARCHAR', 'departures': 'BIGINT', 'arrivals': 'BIGINT',
  'operations': 'BIGINT', 'departure_seats': 'BIGINT', 'avg_departure_seats': 'BIGINT',
  'arrival_seats': 'BIGINT', 'avg_arrival_seats': 'BIGINT'}})""")
Path(tmp.name).unlink()

dep, arr, ops = con.sql("SELECT sum(departures), sum(arrivals), sum(operations) FROM faa").fetchall()[0]
expected = [v for v in (footer or []) if v is not None][:3]
print(f"rows: {len(rows):,}  departures {dep:,}  arrivals {arr:,}  operations {ops:,}")
print("report total line:", ", ".join(f"{v:,}" for v in expected))
if expected != [dep, arr, ops]:
    sys.exit("Sums do not match the report's total line: not writing the parquet file.")

con.execute(f"""CREATE TABLE changes AS SELECT * FROM read_csv('{ROOT / "filters" / "faa_code_changes.csv"}', all_varchar = true)""")
con.execute(f"""CREATE TABLE us AS SELECT local_code, iata_code, gps_code, municipality, iso_region, type
  FROM '{ROOT / "data" / "airports.parquet"}' WHERE iso_country IN ('US', 'PR', 'VI', 'GU', 'AS', 'MP')""")
con.execute("""CREATE TABLE places AS
  SELECT DISTINCT ON (c.code) c.code, u.municipality AS city, replace(u.iso_region, 'US-', '') AS state
  FROM (SELECT DISTINCT coalesce(ch.new_code, f.airport_code) AS code FROM faa f
        LEFT JOIN changes ch ON ch.old_code = f.airport_code) c
  LEFT JOIN us u ON u.local_code = c.code OR u.iata_code = c.code OR u.gps_code = 'K' || c.code
  ORDER BY c.code, (u.local_code = c.code) DESC NULLS LAST, (u.type = 'large_airport') DESC""")
con.execute(f"""COPY (
  SELECT faa.*, coalesce(ch.new_code, faa.airport_code) AS airport_key,
    NOT regexp_full_match(faa.airport_code, '[A-Z]{{4}}') AS is_us,
    CASE WHEN NOT regexp_full_match(faa.airport_code, '[A-Z]{{4}}') THEN p.city END AS city,
    CASE WHEN NOT regexp_full_match(faa.airport_code, '[A-Z]{{4}}') THEN p.state END AS state
  FROM faa LEFT JOIN changes ch ON ch.old_code = faa.airport_code
  LEFT JOIN places p ON p.code = coalesce(ch.new_code, faa.airport_code)
  ORDER BY month, airport_code, flight_type, user_class
) TO '{out}' (FORMAT parquet, COMPRESSION zstd)""")
print("wrote", out.relative_to(ROOT), out.stat().st_size // 1000, "KB")
