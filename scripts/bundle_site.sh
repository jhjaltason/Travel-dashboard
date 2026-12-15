#!/usr/bin/env bash
# Bundle the dashboards into docs/ (no data needed) and apply the fixes malloyyo has no option for.
set -euo pipefail
cd "$(dirname "$0")/.."
malloyyo dashboard bundle --out docs --title "Where private jets land" --no-serve
# The landing page only forwards to seasons.html: forward before any script loads (saves a page load).
sed -i 's|<head>|<head><meta http-equiv="refresh" content="0; url=seasons.html">|' docs/index.html
# Always the light theme. malloyyo's own styles switch to dark colours with the device setting, but the
# cards stay light: turn those rules off, and tell the browser the pages are light only.
sed -i -E 's/@media ?\(prefers-color-scheme: ?dark\)/@media not all/g' docs/assets/site.css docs/assets/*.js
sed -i '1i :root{color-scheme:only light}' docs/assets/site.css
sed -i 's|<meta charset="utf-8">|&\n<meta name="color-scheme" content="only light">|' docs/*.html
if grep -lE 'prefers-color-scheme' docs/*.html docs/assets/*; then
  echo "ERROR: the files above still follow the device's dark mode (did malloyyo change its styles?)" >&2
  exit 1
fi
