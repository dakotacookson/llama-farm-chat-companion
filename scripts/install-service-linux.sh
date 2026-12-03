#!/usr/bin/env bash
set -euo pipefail
APP="${1:-}"
if [ -z "$APP" ]; then
  echo "usage: $0 /path/to/Llama\\ Farm\\ Chat\\ Companion" >&2
  exit 2
fi
UNIT_DIR="$HOME/.config/systemd/user"
mkdir -p "$UNIT_DIR"
cat > "$UNIT_DIR/llama-farm-companion.service" <<EOF
[Unit]
Description=Llama Farm Chat Companion headless harness
After=network-online.target

[Service]
Type=simple
ExecStart="$APP" --service --ozone-platform=headless --disable-gpu --no-sandbox
Restart=always
RestartSec=3
Environment=COMPANION_SERVICE=1

[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now llama-farm-companion.service
echo "Installed. Logs: journalctl --user -u llama-farm-companion -f"
