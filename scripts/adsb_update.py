"""Daily update: process the last few days of adsb.lol, when their release is new or has changed.

adsb.lol sometimes publishes a day's release many hours late, and sometimes publishes a small
partial release first and the full one later. So for each of the last N days this:
  - skips the day when no release exists yet (the next run tries again),
  - skips it when the day file already comes from the release the plan picks now,
  - otherwise (re)processes it with scripts/adsb_day.py into the output folder.

Usage: python3 scripts/adsb_update.py <days_dir> <new_dir> [--back 3]
"""

import argparse
import datetime as dt
import json
import os
import subprocess
import sys
from pathlib import Path

import duckdb

sys.path.insert(0, str(Path(__file__).parent))
from adsb_plan import plan  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("days_dir")
    ap.add_argument("new_dir")
    ap.add_argument("--back", type=int, default=3)
    a = ap.parse_args()
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    today = dt.datetime.now(dt.timezone.utc).date()
    first = (today - dt.timedelta(days=a.back)).isoformat()
    last = (today - dt.timedelta(days=1)).isoformat()
    p = plan(first, last, token)
    Path(a.new_dir).mkdir(parents=True, exist_ok=True)
    plan_file = Path(a.new_dir) / "_plan.json"
    plan_file.write_text(json.dumps(p))
    failed = 0
    for n in range(a.back, 0, -1):
        day = (today - dt.timedelta(days=n)).isoformat()
        if day not in p:
            print(f"{day}: no release yet, will try again tomorrow")
            continue
        have = Path(a.days_dir) / f"adsb_{day}.parquet"
        if have.exists():
            old = duckdb.sql(f"SELECT any_value(release) FROM read_parquet('{have}')").fetchall()[0][0]
            if old == p[day]["tag"]:
                print(f"{day}: up to date ({old})")
                continue
            print(f"{day}: release changed {old} -> {p[day]['tag']}, processing again")
        r = subprocess.run([sys.executable, str(Path(__file__).parent / "adsb_day.py"), day, a.new_dir, "--plan", str(plan_file)])
        if r.returncode:
            print(f"::warning::{day} not processed (exit {r.returncode})")
            failed += 1
    plan_file.unlink()
    sys.exit(1 if failed == a.back else 0)


if __name__ == "__main__":
    main()
