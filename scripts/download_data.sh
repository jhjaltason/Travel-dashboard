#!/usr/bin/env bash
# Rebuilds data/ (not in git): OurAirports airports + countries as parquet,
# and one OPDI flight list month (default 202408). Needs: curl, python3 + duckdb.
# Usage: scripts/download_data.sh [YYYYMM]
set -euo pipefail
cd "$(dirname "$0")/.."
MONTH="${1:-202408}"
mkdir -p data
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
for name in airports countries; do
  curl -fsSL -o "$TMP/$name.csv" "https://davidmegginson.github.io/ourairports-data/$name.csv"
  python3 -c "import duckdb,sys; duckdb.sql(f\"COPY (SELECT * FROM read_csv_auto('{sys.argv[1]}')) TO '{sys.argv[2]}' (FORMAT parquet)\")" \
    "$TMP/$name.csv" "data/$name.parquet"
done
curl -fL --retry 3 -sS -o "data/flight_list_$MONTH.parquet" \
  "https://www.eurocontrol.int/performance/data/download/OPDI/v002/flight_list/flight_list_$MONTH.parquet"
ls -la data/
