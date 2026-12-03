#!/usr/bin/env bash
set -euo pipefail
systemctl --user disable --now llama-farm-companion.service 2>/dev/null || true
rm -f "$HOME/.config/systemd/user/llama-farm-companion.service"
systemctl --user daemon-reload 2>/dev/null || true
