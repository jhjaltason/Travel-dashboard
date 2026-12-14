#!/usr/bin/env bash
# Rebuild the published site: the small tables in docs/data/ and the bundled dashboard.
# Usage: scripts/build_site.sh [europe] [adsb] [inputs]   (model and views always run)
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/build_site_data.py "$@" model jets views
malloyyo dashboard bundle --out docs --title "Where private jets land" --no-serve
# The landing page only forwards to seasons.html: forward before any script loads (saves a page load).
sed -i 's|<head>|<head><meta http-equiv="refresh" content="0; url=seasons.html">|' docs/index.html
