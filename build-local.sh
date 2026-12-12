#!/usr/bin/env bash
# Build the app with local mode bundled, for this OS (Linux: AppImage + deb,
# macOS: dmg + zip). Farm mode is unaffected; this adds the local Harness
# service (local/) and the local TUI to the installer.
#
#   ./build-local.sh                 full app, local service bundled
#   ./build-local.sh --service-only  only the service download for releases:
#       local/build/release/llama-harness-service-<os>-<cpu>.tar.gz (+ .sha256)
#   SKIP_SIDECAR=1 ./build-local.sh  reuse local/build/dist/sidecar
#
# Needs: Python 3.12, Go 1.22+, Node 20+. Windows uses build-local.ps1.
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$PWD
LOCAL=$ROOT/local
DESK=$ROOT/desktop
PY=${PYTHON:-python3.12}
SERVICE_ONLY=; [ "${1:-}" = "--service-only" ] && SERVICE_ONLY=1
case "$(uname -s)" in
  Darwin) OS=darwin; TARGET=--mac ;;
  Linux) OS=linux; TARGET=--linux ;;
  *) echo "unsupported OS (use build-local.ps1 on Windows)"; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64|amd64) GOARCH=amd64 ;;
  arm64|aarch64) GOARCH=arm64 ;;
  *) echo "unsupported CPU $(uname -m)"; exit 1 ;;
esac
step() { printf '\n== %s\n' "$*"; }
sha() { (shasum -a 256 "$1" 2>/dev/null || sha256sum "$1") | cut -d' ' -f1; }

if [ -z "${SKIP_SIDECAR:-}" ]; then
  step "Python environment"
  [ -x "$LOCAL/.venv/bin/python" ] || "$PY" -m venv "$LOCAL/.venv"
  "$LOCAL/.venv/bin/python" -m pip install -q --upgrade pip
  # cryptography from a wheel only: a source build links the system OpenSSL dynamically and clashes with the
  # libssl the bundle ships (macOS Intel: "Symbol not found: _SSL" at launch)
  "$LOCAL/.venv/bin/python" -m pip install -q --only-binary cryptography -r "$LOCAL/requirements-dev.txt"

  step "Local Harness service (PyInstaller)"
  cd "$LOCAL"
  rm -rf build/dist build/work
  .venv/bin/python packaging/build_catalogs.py --out build/catalogs || echo "(no catalog snapshots; the app fetches them online)"
  .venv/bin/python packaging/license_inventory.py --out build/licenses
  .venv/bin/python -m PyInstaller packaging/sidecar.spec --distpath build/dist --workpath build/work -y --log-level WARN
  build/dist/sidecar/llama-harness-service --selftest
  cd "$ROOT"
fi

if [ -n "$SERVICE_ONLY" ]; then
  step "Local TUI (shipped inside the service download)"
  mkdir -p "$LOCAL/build/dist/sidecar/harness-local"
  ASSET=harness-$OS-$GOARCH
  (cd "$LOCAL/tui" && CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o "$LOCAL/build/dist/sidecar/harness-local/$ASSET" .)
  printf '{"tag": "local", "asset": "%s", "sha256": "%s"}\n' "$ASSET" "$(sha "$LOCAL/build/dist/sidecar/harness-local/$ASSET")" \
    > "$LOCAL/build/dist/sidecar/harness-local/manifest.json"

  step "Service download"
  mkdir -p "$LOCAL/build/release"
  OUT=$LOCAL/build/release/llama-harness-service-$OS-$GOARCH.tar.gz
  tar -czf "$OUT" -C "$LOCAL/build/dist/sidecar" .
  echo "$(sha "$OUT")  $(basename "$OUT")" > "$OUT.sha256"
  ls -l "$OUT" "$OUT.sha256"
  exit 0
fi

step "Local TUI (lrf in local mode)"
mkdir -p "$DESK/resources/harness-local"
ASSET=harness-$OS-$GOARCH
(cd "$LOCAL/tui" && CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o "$DESK/resources/harness-local/$ASSET" .)
printf '{"tag": "local", "asset": "%s", "sha256": "%s"}\n' "$ASSET" "$(sha "$DESK/resources/harness-local/$ASSET")" \
  > "$DESK/resources/harness-local/manifest.json"

step "Desktop app"
cd "$DESK"
if [ "$OS" = darwin ] && [ -z "${CSC_LINK:-}${CSC_NAME:-}" ]; then
  # no Developer ID certificate: sign with a local certificate (scripts/macos-dev-sign.sh)
  export CSC_IDENTITY_AUTO_DISCOVERY=false MACOS_LOCAL_SIGN=1
fi
node scripts/stage-sidecar.js --from "$LOCAL/build/dist/sidecar"
[ -d node_modules ] || npm ci --no-audit --no-fund
LLAMA_LOCAL_BUILD=1 npx electron-builder --config electron-builder.config.js $TARGET --publish never
step "Done"
ls -1 "$DESK/dist" | grep -Ei '\.(AppImage|deb|dmg|zip)$' || true
