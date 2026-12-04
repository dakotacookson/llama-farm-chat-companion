#!/usr/bin/env bash
set -euo pipefail

APP="${1:-}"
if [ -z "$APP" ]; then
  echo "usage: $0 /path/to/App.app" >&2
  exit 2
fi
if [ "$(uname -s)" != "Darwin" ]; then
  echo "macos-dev-sign.sh is macOS only" >&2
  exit 0
fi

DESKTOP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CERT_DIR="$DESKTOP_DIR/build/local-codesign"
mkdir -p "$CERT_DIR"

IDENTITY="Llama Farm Harness Local"
CA_CRT="$CERT_DIR/ca.crt"
CA_KEY="$CERT_DIR/ca.key"
LEAF_CRT="$CERT_DIR/leaf.crt"
LEAF_KEY="$CERT_DIR/leaf.key"
LEAF_P12="$CERT_DIR/leaf.p12"
P12_PASS="llama-local"

if [ ! -f "$LEAF_P12" ]; then
  echo "==> Creating local code-signing certificate in $CERT_DIR"
  openssl genrsa -out "$CA_KEY" 2048 >/dev/null 2>&1
  openssl req -x509 -new -nodes -key "$CA_KEY" -sha256 -days 3650 \
    -subj "/CN=Llama Farm Harness Local CA" -out "$CA_CRT"
  openssl genrsa -out "$LEAF_KEY" 2048 >/dev/null 2>&1
  openssl req -new -key "$LEAF_KEY" -subj "/CN=$IDENTITY" \
    -out "$CERT_DIR/leaf.csr"
  cat > "$CERT_DIR/leaf.ext" <<EOF
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
extendedKeyUsage=critical,codeSigning
EOF
  openssl x509 -req -in "$CERT_DIR/leaf.csr" -CA "$CA_CRT" -CAkey "$CA_KEY" \
    -CAcreateserial -out "$LEAF_CRT" -days 3650 -sha256 \
    -extfile "$CERT_DIR/leaf.ext" >/dev/null 2>&1
  openssl pkcs12 -export -inkey "$LEAF_KEY" -in "$LEAF_CRT" -certfile "$CA_CRT" \
    -name "$IDENTITY" -out "$LEAF_P12" -passout "pass:$P12_PASS" >/dev/null 2>&1
fi

KEYCHAIN="$HOME/Library/Keychains/login.keychain-db"
security import "$LEAF_P12" -k "$KEYCHAIN" -P "$P12_PASS" \
  -T /usr/bin/codesign -T /usr/bin/security >/dev/null 2>&1 || true

if ! security verify-cert -c "$CA_CRT" >/dev/null 2>&1; then
  echo "==> Trusting the local CA (sudo required once)"
  sudo security add-trusted-cert -d -r trustRoot \
    -k /Library/Keychains/System.keychain "$CA_CRT"
fi

if ! security find-identity -v -p codesigning "$KEYCHAIN" | grep -q "$IDENTITY"; then
  echo "error: local code-signing identity '$IDENTITY' is not usable." >&2
  echo "Try: security find-identity -v -p codesigning" >&2
  exit 1
fi

echo "==> Signing nested code in $APP"
while IFS= read -r -d '' f; do
  if file -b "$f" | grep -q 'Mach-O'; then
    codesign --force --timestamp=none --options runtime \
      --sign "$IDENTITY" "$f"
  fi
done < <(find "$APP/Contents" -depth -type f -print0)

while IFS= read -r -d '' d; do
  [ "$d" = "$APP" ] && continue
  case "$d" in
    *.app)
      codesign --force --timestamp=none --options runtime \
        --entitlements "$DESKTOP_DIR/build/entitlements.mac.inherit.plist" \
        --sign "$IDENTITY" "$d"
      ;;
    *.framework|*.xpc)
      codesign --force --timestamp=none --options runtime \
        --sign "$IDENTITY" "$d"
      ;;
  esac
done < <(find "$APP/Contents" -depth -type d -print0)

codesign --force --timestamp=none --options runtime \
  --entitlements "$DESKTOP_DIR/build/entitlements.mac.plist" \
  --sign "$IDENTITY" "$APP"

xattr -cr "$APP" || true

codesign --verify --deep --strict --verbose=2 "$APP"
echo "==> Locally signed $APP with '$IDENTITY'"
