#!/usr/bin/env bash
set -euo pipefail
APP="${1:-}"
if [ -z "$APP" ]; then
  echo "usage: $0 /Applications/Llama\\ Farm\\ Chat\\ Companion.app/Contents/MacOS/Llama\\ Farm\\ Chat\\ Companion" >&2
  exit 2
fi
PLIST="$HOME/Library/LaunchAgents/com.dakotacookson.llamafarmchat.service.plist"
mkdir -p "$(dirname "$PLIST")"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.dakotacookson.llamafarmchat.service</string>
  <key>ProgramArguments</key><array>
    <string>$APP</string><string>--service</string>
  </array>
  <key>EnvironmentVariables</key><dict>
    <key>COMPANION_SERVICE</key><string>1</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/llama-farm-companion.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/llama-farm-companion.log</string>
</dict></plist>
EOF
launchctl unload "$PLIST" 2>/dev/null || true
launchctl load "$PLIST"
echo "Installed $PLIST"
