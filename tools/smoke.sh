#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node --check desktop/main.js desktop/preload.js desktop/shell.js \
  desktop/lib/util.js desktop/lib/companion.js desktop/lib/workfs.js \
  desktop/lib/snapshots.js desktop/lib/vcs.js desktop/lib/plugins.js \
  tools/preview-server.js
npm --prefix desktop test
echo "companion smoke: ok"
