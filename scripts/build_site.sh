#!/usr/bin/env bash
# Rebuild the published site: the small tables in docs/data/ and the bundled dashboard.
# Usage: scripts/build_site.sh [europe] [adsb] [inputs]   (model and views always run)
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/build_site_data.py "$@" model jets views
bash scripts/bundle_site.sh
