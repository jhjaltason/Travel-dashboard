#!/usr/bin/env bash
# Rebuild the published site: the small tables in docs/data/ and the bundled dashboard.
# Usage: scripts/build_site.sh [europe] [adsb] [inputs]   (model always runs)
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/build_site_data.py "$@" model
malloyyo dashboard bundle --out docs --title "Where private jets land" --no-serve
