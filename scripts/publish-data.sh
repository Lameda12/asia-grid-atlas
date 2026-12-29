#!/usr/bin/env bash
# Publish the locally built site data + ODbL dataset as a GitHub release, then redeploy.
#   scripts/publish-data.sh
set -euo pipefail
cd "$(dirname "$0")/.."
tag="data-$(date -u +%Y%m%d-%H%M)"
zip=$(ls -t data/release/asia-grid-osm-*.zip | head -1)
notes="Site data and the derived OpenStreetMap power dataset.

- grid.pmtiles, meta.json, search.json: what the site loads
- $(basename "$zip"): lines, plants, substations as GeoJSON + coverage report

Data © OpenStreetMap contributors, available under the Open Database License (ODbL) 1.0.
https://www.openstreetmap.org/copyright"
gh release create "$tag" public/data/grid.pmtiles public/data/meta.json public/data/search.json "$zip" \
  --title "Data $tag" --notes "$notes" --latest=false
gh workflow run deploy.yml
echo "published $tag"
