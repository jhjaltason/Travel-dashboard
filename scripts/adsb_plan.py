"""List adsb.lol daily releases once and choose ONE per day: the largest prod-*/staging-*
release (never mlatonly, never several combined).

Writes a JSON plan {day: {"tag", "urls", "bytes"}} for a range of days, plus, when asked,
a GitHub Actions matrix that splits the days into N chunks.

Usage:
  python3 scripts/adsb_plan.py --last-days 365 --out plan.json --chunks 20 --matrix matrix.json
  python3 scripts/adsb_plan.py --day 2026-12-12 --out plan.json
"""

import argparse
import datetime as dt
import json
import os
import urllib.request

UA = {"User-Agent": "travel-dashboard-adsb-processor"}


def api(url, token):
    h = dict(UA, Accept="application/vnd.github+json")
    if token:
        h["Authorization"] = f"Bearer {token}"
    with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=120) as r:
        return json.load(r)


def releases_for_year(year, oldest_day, token):
    """Yield releases of globe_history_<year>, newest first, until older than oldest_day."""
    page = 1
    while True:
        rels = api(f"https://api.github.com/repos/adsblol/globe_history_{year}/releases?per_page=100&page={page}", token)
        if not rels:
            return
        yield from rels
        if rels[-1]["tag_name"][1:11].replace(".", "-") < oldest_day:
            return
        page += 1


def plan(first_day, last_day, token=None):
    days = {}
    for year in range(int(first_day[:4]), int(last_day[:4]) + 1):
        try:
            rels = list(releases_for_year(year, first_day, token))
        except urllib.error.HTTPError as e:
            print(f"globe_history_{year}: {e}")
            continue
        for rel in rels:
            tag = rel["tag_name"]
            day = tag[1:11].replace(".", "-")
            if not (first_day <= day <= last_day) or "-planes-readsb-" not in tag or "mlat" in tag:
                continue
            assets = sorted((a for a in rel["assets"] if ".tar" in a["name"]), key=lambda a: a["name"])
            size = sum(a["size"] for a in assets)
            if assets and size > days.get(day, {}).get("bytes", -1):
                days[day] = {"tag": tag, "urls": [a["browser_download_url"] for a in assets], "bytes": size,
                             "candidates": days.get(day, {}).get("candidates", 0) + 1}
            elif day in days:
                days[day]["candidates"] += 1
    return dict(sorted(days.items()))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--last-days", type=int)
    ap.add_argument("--day")
    ap.add_argument("--out", required=True)
    ap.add_argument("--chunks", type=int, default=0)
    ap.add_argument("--matrix")
    a = ap.parse_args()
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if a.day:
        first = last = a.day
    else:
        last_d = dt.date.today() - dt.timedelta(days=1)
        first = (last_d - dt.timedelta(days=a.last_days - 1)).isoformat()
        last = last_d.isoformat()
    p = plan(first, last, token)
    json.dump(p, open(a.out, "w"), indent=1)
    want = (dt.date.fromisoformat(last) - dt.date.fromisoformat(first)).days + 1
    print(f"{len(p)} of {want} days have a release ({first} .. {last}); "
          f"{sum(v['bytes'] for v in p.values()) / 1e12:.2f} TB in the chosen releases")
    missing = [d for d in (dt.date.fromisoformat(first) + dt.timedelta(n) for n in range(want)) if d.isoformat() not in p]
    if missing:
        print("missing days:", ", ".join(d.isoformat() for d in missing[:40]))
    if a.chunks and a.matrix:
        days = list(p)
        n = max(1, min(a.chunks, len(days)))
        chunks = [",".join(days[i::n]) for i in range(n)]
        json.dump({"include": [{"chunk": i, "days": c} for i, c in enumerate(chunks)]}, open(a.matrix, "w"))


if __name__ == "__main__":
    main()
