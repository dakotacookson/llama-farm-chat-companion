#!/usr/bin/env bash
set -euo pipefail
PLIST="$HOME/Library/LaunchAgents/com.dakotacookson.llamafarmchat.service.plist"
launchctl unload "$PLIST" 2>/dev/null || true
rm -f "$PLIST"
