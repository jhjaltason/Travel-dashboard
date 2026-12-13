#!/usr/bin/env bash
# Rebuilds data/ (not in git): OurAirports airports + countries as parquet,
# and OPDI flight list months (default 202408). Needs: curl, python3 + duckdb.
# Usage: scripts/download_data.sh [YYYYMM ...]
#        scripts/download_data.sh $(seq -f %g 202201 202212)   # several months
# A month already downloaded in full is skipped.
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -eq 0 ] && set -- 202408
mkdir -p data
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
for name in airports countries; do
  curl -fsSL -o "$TMP/$name.csv" "https://davidmegginson.github.io/ourairports-data/$name.csv"
  python3 -c "import duckdb,sys; duckdb.sql(f\"COPY (SELECT * FROM read_csv_auto('{sys.argv[1]}')) TO '{sys.argv[2]}' (FORMAT parquet)\")" \
    "$TMP/$name.csv" "data/$name.parquet"
done
BASE=https://www.eurocontrol.int/performance/data/download/OPDI/v002/flight_list
missing=()
for MONTH in "$@"; do
  url="$BASE/flight_list_$MONTH.parquet"; out="data/flight_list_$MONTH.parquet"
  size=$(curl -sIL --max-time 60 "$url" | awk 'tolower($1)=="content-length:"{s=$2} END{print s+0}')
  code=$(curl -sIL --max-time 60 -o /dev/null -w '%{http_code}' "$url")
  if [ "$code" != 200 ]; then echo "$MONTH: not available (HTTP $code)"; missing+=("$MONTH"); continue; fi
  if [ -f "$out" ] && [ "$(stat -c %s "$out")" = "$size" ]; then echo "$MONTH: already here"; continue; fi
  curl -fL --retry 3 -sS -o "$out" "$url" && echo "$MONTH: downloaded $(stat -c %s "$out") bytes"
done
[ ${#missing[@]} -gt 0 ] && echo "Missing months: ${missing[*]}"
exit 0
