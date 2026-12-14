"""Turn ONE day of adsb.lol open historical data into a small parquet of private jet flights.

Source: GitHub releases of adsblol/globe_history_<year> (ODbL 1.0, no login). Each
release is one UTC day: a tar (sometimes split into .tar.aa, .tar.ab, ...) with one
gzipped JSON trace per aircraft (traces/<xx>/trace_full_<hex>.json).

Steps
  1. Pick ONE release for the day: the largest of prod-*/staging-* (never mlatonly,
     never several combined: they are copies of the same day from different servers).
  2. Stream the tar from GitHub (nothing raw is stored on disk) and open only the
     trace files of aircraft that pass the private jet filter: business jet type code
     (filters/business_jet_typecodes.csv) or a VIP airliner model
     (filters/vip_airliner_model_patterns.csv), looked up in the aircraft database
     adsb.lol uses (wiedehopf/tar1090-db). Military aircraft (database flag) and
     government operators (filters/government_operators.csv) are dropped.
  3. Cut each trace into flights: a new flight starts where readsb marks a new leg,
     after 20+ minutes without data when the aircraft was low on both sides, or
     after 6+ hours without data. Flights shorter than 10 minutes / 20 km are dropped.
  4. Departure / arrival airport = the nearest OurAirports airport (large, medium or
     small; small ones count double the distance) within 15 km of the first / last
     point, if that point is on the ground or within 3,000 ft of the airport's
     elevation (tier "low"); else the nearest within 25 km if the point is within
     6,000 ft of it (tier "near", for mountain airports where receivers lose the jet
     behind ridges); else, for high mountain airports only (4,000 ft+, medium/large),
     the nearest within 60 km if the point is below 22,000 ft (tier "mountain").
     Otherwise the end is unknown (lost in the air).
  5. A flight still in the air at the start or end of the day is marked open_start /
     open_end; scripts/adsb_combine.py stitches those across midnight.

Output: <out_dir>/adsb_<YYYY-MM-DD>.parquet with one row per flight:
  day, hex, registration, typecode, dep_airport, dep_time, arr_airport, arr_time,
  dep_low, arr_low, open_start, open_end, max_alt_ft, dep_tier, arr_tier ('low' | 'near' | 'mountain' | empty),
  dep_lat, dep_lon, dep_alt_ft, arr_lat, arr_lon, arr_alt_ft (first / last tracked point), release
No owner names are stored.

Usage: python3 scripts/adsb_day.py 2026-12-11 out_dir [--plan plan.json] [--aircraft-db aircraft.csv.gz] [--airports airports.csv]
"""

import argparse
import csv
import gzip
import io
import json
import math
import os
import re
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
FILTERS = ROOT / "filters"
AIRCRAFT_DB_URL = "https://github.com/wiedehopf/tar1090-db/raw/csv/aircraft.csv.gz"
AIRPORTS_URL = "https://davidmegginson.github.io/ourairports-data/airports.csv"
UA = {"User-Agent": "travel-dashboard-adsb-processor"}

LEG_GAP_LOW = 20 * 60        # s without data, low on both sides -> landed in between
LEG_GAP_ANY = 6 * 3600       # s without data at any altitude -> new flight
LOW_ABOVE_AIRPORT = 3000     # ft above airport elevation that still counts as "at the airport"
AIRPORT_RADIUS_KM = 15
# Second tier, for mountain airports (Aspen, Vail, Sun Valley): receivers lose jets behind the
# ridges before they are that low. A track that ENDS (or starts) within 25 km of an airport
# and at most 6,000 ft above it is taken to land (take off) there.
NEAR_ABOVE_AIRPORT = 6000
NEAR_RADIUS_KM = 25
# Third tier, high mountain airports only (elevation 4,000 ft+, medium/large): in the Rockies
# tracks often vanish at 15-20,000 ft, 20-50 km out. A track ending below 22,000 ft within
# 60 km of such an airport, at most 15,000 ft above it, lands (takes off) at the nearest one.
MOUNTAIN_MIN_ELEV = 4000
MOUNTAIN_RADIUS_KM = 60
MOUNTAIN_ABOVE_AIRPORT = 15000
MOUNTAIN_MAX_ALT = 22000
EDGE_S = 15 * 60             # a flight airborne within 15 min of midnight is "open"


def http(url, token=None):
    headers = dict(UA)
    if token and "api.github.com" in url:
        headers["Authorization"] = f"Bearer {token}"
    return urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=120)


def pick_release(day, token, plan_file=None):
    """ONE release for the day: the largest non-mlat one (see scripts/adsb_plan.py)."""
    if plan_file:
        p = json.load(open(plan_file)).get(day)
    else:
        sys.path.insert(0, str(Path(__file__).parent))
        from adsb_plan import plan
        p = plan(day, day, token).get(day)
    return (p["tag"], p["urls"], p["bytes"]) if p else None


class Chain(io.RawIOBase):
    """Read several URLs one after another as one stream (split tar parts)."""

    def __init__(self, urls):
        self.urls = list(urls)
        self.cur = None
        self.bytes = 0

    def readable(self):
        return True

    def readinto(self, b):
        while True:
            if self.cur is None:
                if not self.urls:
                    return 0
                self.cur = http(self.urls.pop(0))
            n = self.cur.readinto(b)
            if n:
                self.bytes += n
                return n
            self.cur.close()
            self.cur = None


def load_private_jet_hexes(db_path):
    types = {r["typecode"] for r in csv.DictReader(open(FILTERS / "business_jet_typecodes.csv"))}
    vip = [r["pattern"].lower() for r in csv.DictReader(open(FILTERS / "vip_airliner_model_patterns.csv"))]
    gov = [r["pattern"] for r in csv.DictReader(open(FILTERS / "government_operators.csv"))]
    gov_re = re.compile("^(" + "|".join(re.escape(p).replace("%", ".*") for p in gov) + ")$")
    keep, stats = {}, {"military": 0, "government": 0}
    with gzip.open(db_path, "rt", encoding="utf-8", errors="replace") as f:
        for line in f:
            p = line.rstrip("\n").split(";")
            if len(p) < 7:
                continue
            hexid, reg, typ, flags, desc, _year, ownop = p[:7]
            if not (typ in types or any(v in desc.lower() for v in vip)):
                continue
            if flags[:1] == "1":
                stats["military"] += 1
                continue
            if ownop and gov_re.match(ownop.upper()):
                stats["government"] += 1
                continue
            keep[hexid.lower()] = (reg or None, typ or None)
    return keep, stats


class Airports:
    def __init__(self, path):
        self.grid = {}
        con = duckdb.connect()
        rows = con.execute(f"""
            SELECT ident, latitude_deg, longitude_deg, coalesce(elevation_ft, 0), type = 'small_airport'
            FROM read_csv('{path}', header = true, all_varchar = false)
            WHERE type IN ('large_airport', 'medium_airport', 'small_airport')
              AND latitude_deg IS NOT NULL""").fetchall()
        for ident, lat, lon, elev, small in rows:
            self.grid.setdefault((int(math.floor(lat)), int(math.floor(lon))), []).append((ident, lat, lon, float(elev), small))

    def nearest(self, lat, lon, radius=AIRPORT_RADIUS_KM, mountain=False):
        best = None
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                for a in self.grid.get((int(math.floor(lat)) + dy, int(math.floor(lon)) + dx), ()):
                    if mountain and (a[4] or a[3] < MOUNTAIN_MIN_ELEV):
                        continue
                    km = haversine(lat, lon, a[1], a[2])
                    if km > radius:
                        continue
                    score = km * (2 if a[4] else 1)
                    if best is None or score < best[0]:
                        best = (score, a)
        return best[1] if best else None


def haversine(la1, lo1, la2, lo2):
    p = math.pi / 180
    h = math.sin((la2 - la1) * p / 2) ** 2 + math.cos(la1 * p) * math.cos(la2 * p) * math.sin((lo2 - lo1) * p / 2) ** 2
    return 12742 * math.asin(min(1.0, math.sqrt(h)))


def split_legs(pts):
    """pts: list of (t, lat, lon, alt_ft or None, ground, newleg). Returns list of point lists."""
    legs, cur = [], []
    for p in pts:
        if cur:
            prev = cur[-1]
            gap = p[0] - prev[0]
            low_prev = prev[4] or (prev[3] is not None and prev[3] < 10000)
            low_now = p[4] or (p[3] is not None and p[3] < 10000)
            if p[5] or gap > LEG_GAP_ANY or (gap > LEG_GAP_LOW and low_prev and low_now):
                legs.append(cur)
                cur = []
        cur.append(p)
    if cur:
        legs.append(cur)
    return legs


def end_airport(p, airports):
    """(airport, low, tier) for a leg's first or last point. tier 'low': on the ground or within
    3,000 ft of an airport within 15 km; tier 'near': within 6,000 ft of one within 25 km."""
    a = airports.nearest(p[1], p[2])
    if a and (p[4] or (p[3] is not None and p[3] - a[3] <= LOW_ABOVE_AIRPORT)):
        return a[0], True, "low"
    b = airports.nearest(p[1], p[2], NEAR_RADIUS_KM)
    if b and p[3] is not None and p[3] - b[3] <= NEAR_ABOVE_AIRPORT:
        return b[0], True, "near"
    if p[3] is not None and p[3] <= MOUNTAIN_MAX_ALT:
        c = airports.nearest(p[1], p[2], MOUNTAIN_RADIUS_KM, mountain=True)
        if c and p[3] - c[3] <= MOUNTAIN_ABOVE_AIRPORT:
            return c[0], True, "mountain"
    return None, False, None


def process_trace(obj, meta, airports, day_start, day_end, rows, release):
    base = obj.get("timestamp", 0)
    pts = []
    for e in obj.get("trace", []):
        if len(e) < 7 or e[1] is None:
            continue
        alt = e[3]
        ground = alt == "ground"
        pts.append((base + e[0], e[1], e[2], 0 if ground else (alt if isinstance(alt, (int, float)) else None), ground, bool(e[6] & 2)))
    if len(pts) < 5:
        return
    pts.sort(key=lambda p: p[0])
    for leg in split_legs(pts):
        # trim taxiing: keep from the last ground point before take-off to the first after landing
        air = [i for i, p in enumerate(leg) if not p[4]]
        if not air:
            continue
        a0, a1 = air[0], air[-1]
        s = max(0, a0 - 1)
        e = min(len(leg) - 1, a1 + 1)
        leg = leg[s:e + 1]
        first, last = leg[0], leg[-1]
        dur = last[0] - first[0]
        alts = [p[3] for p in leg if p[3] is not None]
        max_alt = max(alts) if alts else None
        if dur < 600 or haversine(first[1], first[2], last[1], last[2]) < 20 or (max_alt is not None and max_alt < 3000):
            continue
        dep, dep_low, dep_tier = end_airport(first, airports)
        arr, arr_low, arr_tier = end_airport(last, airports)
        open_start = (not first[4]) and first[0] - day_start < EDGE_S and not dep_low
        open_end = (not last[4]) and day_end - last[0] < EDGE_S and not arr_low
        rows.append((meta[0] or obj.get("r"), meta[1] or obj.get("t"), obj["icao"].lower(),
                     dep, first[0], arr, last[0], dep_low, arr_low, open_start, open_end, max_alt,
                     dep_tier, arr_tier, first[1], first[2], first[3], last[1], last[2], last[3]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("day")
    ap.add_argument("out_dir")
    ap.add_argument("--aircraft-db")
    ap.add_argument("--airports")
    ap.add_argument("--plan", help="JSON from scripts/adsb_plan.py (saves GitHub API calls)")
    args = ap.parse_args()
    t0 = time.time()
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    work = out_dir / "_work"
    work.mkdir(exist_ok=True)

    db = args.aircraft_db or str(work / "aircraft.csv.gz")
    if not os.path.exists(db):
        with http(AIRCRAFT_DB_URL) as r, open(db, "wb") as f:
            f.write(r.read())
    apt = args.airports or str(work / "airports.csv")
    if not os.path.exists(apt):
        with http(AIRPORTS_URL) as r, open(apt, "wb") as f:
            f.write(r.read())
    keep, dbstats = load_private_jet_hexes(db)
    airports = Airports(apt)

    rel = pick_release(args.day, token, args.plan)
    if not rel:
        print(f"{args.day}: no release found", file=sys.stderr)
        sys.exit(3)
    tag, urls, size = rel
    print(f"{args.day}: release {tag} ({size / 1e9:.2f} GB, {len(urls)} part(s)); {len(keep):,} private jets in the filter")

    import datetime as dt
    day_start = dt.datetime.fromisoformat(args.day).replace(tzinfo=dt.timezone.utc).timestamp()
    day_end = day_start + 86400
    rows, seen, opened = [], 0, 0
    stream = Chain(urls)
    pat = re.compile(r"trace_full_([0-9a-f~]+)\.json$")
    with tarfile.open(fileobj=io.BufferedReader(stream, 1 << 20), mode="r|") as tar:
        for m in tar:
            mm = pat.search(m.name)
            if not mm:
                continue
            seen += 1
            hexid = mm.group(1)
            if hexid not in keep:
                continue
            raw = tar.extractfile(m).read()
            try:
                obj = json.loads(gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw)
            except Exception:
                continue
            if obj.get("dbFlags", 0) & 1:  # military flag in the trace itself
                continue
            opened += 1
            process_trace(obj, keep[hexid], airports, day_start, day_end, rows, tag)

    out = out_dir / f"adsb_{args.day}.parquet"
    con = duckdb.connect()
    con.execute("""CREATE TABLE f (registration VARCHAR, typecode VARCHAR, hex VARCHAR, dep_airport VARCHAR, dep_epoch DOUBLE,
        arr_airport VARCHAR, arr_epoch DOUBLE, dep_low BOOLEAN, arr_low BOOLEAN, open_start BOOLEAN, open_end BOOLEAN, max_alt_ft DOUBLE,
        dep_tier VARCHAR, arr_tier VARCHAR, dep_lat DOUBLE, dep_lon DOUBLE, dep_alt_ft DOUBLE, arr_lat DOUBLE, arr_lon DOUBLE, arr_alt_ft DOUBLE)""")
    if rows:
        con.executemany("INSERT INTO f VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
    con.execute(f"""COPY (SELECT DATE '{args.day}' AS day, hex, registration, typecode,
        dep_airport, to_timestamp(dep_epoch)::TIMESTAMP AS dep_time, arr_airport, to_timestamp(arr_epoch)::TIMESTAMP AS arr_time,
        dep_low, arr_low, open_start, open_end, max_alt_ft, dep_tier, arr_tier,
        dep_lat, dep_lon, dep_alt_ft, arr_lat, arr_lon, arr_alt_ft, '{tag}' AS release
        FROM f ORDER BY hex, dep_time) TO '{out}' (FORMAT parquet, COMPRESSION zstd)""")
    both = sum(1 for r in rows if r[3] and r[5])
    print(f"{args.day}: {seen:,} aircraft in the release, {opened:,} private jet traces opened, {len(rows):,} flights "
          f"({both:,} with both airports), {stream.bytes / 1e9:.2f} GB streamed, {time.time() - t0:.0f} s -> {out}")
    print(f"  filter dropped {dbstats['military']:,} military and {dbstats['government']:,} government jets from the database")


if __name__ == "__main__":
    main()
