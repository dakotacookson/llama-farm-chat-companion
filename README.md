# Llama Farm Chat Companion

[![Release](https://img.shields.io/github/v/release/dakotacookson/llama-farm-chat-companion?style=flat-square)](https://github.com/dakotacookson/llama-farm-chat-companion/releases)
[![CI](https://github.com/dakotacookson/llama-farm-chat-companion/actions/workflows/ci.yml/badge.svg)](https://github.com/dakotacookson/llama-farm-chat-companion/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/dakotacookson/llama-farm-chat-companion?style=flat-square)](LICENSE)

**The Assistant, in your pocket and on your desktop.** Native-feeling
companion clients for the [Llama RPC Farm](https://github.com/dakotacookson/Llama-RPC-Farm)
Chat Assistant — Android, Windows, Linux (including Raspberry Pi), and macOS.

The companions are deliberately thin: they connect to your farm over LAN or
Tailscale, load the Assistant, and hide the rest of the dashboard. Models,
tools, memory, agents, files, and access control stay on the farm.

<p align="center">
  <img src="docs/img/assistant-chat.png" alt="Chat assistant with tools, memory, and sub-agents" width="49%">
  <img src="docs/img/assistant-tools.png" alt="Assistant Tools panel with Skills and MCP servers" width="49%">
</p>
<p align="center">
  <img src="docs/img/assistant-skills.png" alt="Assistant Skills picker" width="49%">
  <img src="docs/img/assistant-agents.png" alt="Assistant Agents panel with sub-agent cards" width="49%">
</p>
<p align="center">
  <img src="docs/img/assistant-cloud.png" alt="Assistant settings: optional Ollama Cloud provider" width="70%">
</p>

## Download

Open **[Releases](https://github.com/dakotacookson/llama-farm-chat-companion/releases)**.
Every merge to `main` publishes an immutable `release-<version>` plus a moving
`main-latest` pointer; each release includes `SHA256SUMS.txt` and a manifest.

| Platform | Asset | Notes |
| --- | --- | --- |
| Android | `llama-farm-chat-companion-<version>-android.apk` | Universal APK, Android 7+ |
| Windows | `...-win-x64-setup.exe` / `...-portable.exe` | Installer or portable |
| Linux x64 | `...-linux-x86_64.AppImage` / `.deb` | AppImage or Debian package |
| Linux arm64 | `...-linux-arm64.AppImage` / `.deb` | Raspberry Pi 4/5, 64-bit OS |
| macOS | `...-mac-arm64.dmg` / `.zip` | Apple Silicon; unsigned |

The Android APK uses a committed public debug-grade keystore so sideloaded
updates install over each other. It is not intended for Play Store
distribution.

## What you get

- **One Assistant everywhere** — the same per-key chat, skills, MCP tools,
  memory, artifacts, todos, and sub-agents as the farm web UI.
- **Local or cloud models** — the companion follows the farm Assistant's
  provider choice, including the optional Ollama Cloud provider.
- **Desktop terminal harness** — optionally let Assistant `run_terminal`
  commands execute on the companion machine instead of the farm sandbox.
- **Native framing** — the companion loads only the Assistant, with a slim
  Chat/Theme toolbar and the farm's own Settings → Theme panel.
- **Session and key handling** — use a farm API key, a web login, or both.
  The key is attached by the native shell and never injected into the page.
- **ARM64 support** — Linux arm64 builds mirror the farm's Raspberry Pi
  support; Android runs the same universal APK on phones and tablets.

## Desktop UI

The desktop app is a single window:

- A local connection/setup screen, then the farm Assistant framed below a
  slim Chat/Theme toolbar.
- **Chat** returns to the Assistant; **Theme** opens the farm's Settings →
  Theme panel, including theme variants, backgrounds, ribbon/glow/opacity,
  animations, and the custom theme builder.
- The menu holds Connection settings, Reload farm, Open in browser, Log out,
  and the standard Edit/View/Window menus and shortcuts.
- Window size and position persist; loading, offline, and error states are
  handled in the shell.

## Native terminal harness (desktop)

The desktop companion can be the Assistant's terminal instead of the farm's
Open Terminal sandbox.

- Enable **Use this device as the terminal harness** on the connection screen.
- The companion sets `farm_companion=1` for the farm origin and long-polls
  `POST /api/assistant/companion/harness/poll`; `run_terminal` then executes
  locally (PowerShell on Windows, bash on Linux/macOS) and submits results to
  `/api/assistant/companion/harness/result`.
- Disable it to fall back to the farm's Open Terminal sandbox. Commands run
  locally only while the app is open and the harness is enabled.
- This is a trusted-device feature: model-generated commands run with your
  user account. Read the toggle text before enabling it.
- Android keeps using Open Terminal; arbitrary native shells are not exposed.

## Connect

1. Make sure the farm is reachable on the LAN/VPN, for example Tailscale
   `100.x.y.z` on port `8199`.
2. Open the companion and enter the farm URL: `http://<ip>:8199` or `https://…`.
3. Authenticate with either:
   - a farm **API key** (`sk-farm-…`) from the farm's Access tab, or
   - your **web login** (username/password).

The URL and key are stored locally — Android uses encrypted
SharedPreferences; desktop uses Electron `safeStorage` when available. The key
is sent only to your farm.

## Security and framing

- The farm runs in a sandboxed desktop `WebContentsView` with no
  preload/Node access.
- The API key is attached by the native shell as a Bearer header/cookie; it is
  never written into the page DOM or URLs.
- Permissions are origin-scoped, external links open in your browser, and
  certificate errors are never bypassed.
- Android uses the farm's normal session cookie and encrypted local storage.
- Prefer Tailscale HTTPS. Plain HTTP is acceptable only on a trusted LAN;
  do not expose the farm directly to the public internet.

## Raspberry Pi / ARM64 Linux

The desktop companion ships 64-bit Linux ARM64 builds for Raspberry Pi 4/5 and
other arm64 SBCs.

- Use a 64-bit OS (Raspberry Pi OS 64-bit / Trixie or Bookworm). 32-bit armhf
  is not supported by the current Electron runtime.
- Download `...-linux-arm64.AppImage`, `chmod +x`, and run it, or install the
  `.deb` with `sudo apt install ./llama-farm-chat-companion_*_arm64.deb`.
- A Pi is a GUI companion only. On a headless Pi, use the farm web UI or an
  Android device; Tailscale works the same way.

## Repository layout

```text
android/   Kotlin WebView client, setup/login, secure prefs, JVM tests
desktop/   Electron shell, farm view, auth/cookies, harness, node:test tests
scripts/   Companion version computation
docs/      Release pipeline notes and screenshots
VERSION    Floor for the rolling release line
```

## Build and release

CI:

- `release.yml` — on `main` and manual dispatch: compute the next immutable
  `release-<version>`, run tests, build Android + desktop installers, and
  publish all assets plus checksums/manifest. It also maintains the
  `main-latest` pointer.
- `ci.yml` — pull-request tests only.

Local:

```bash
# Android (requires Android SDK + JDK 17)
cd android && gradle testReleaseUnitTest assembleRelease --no-daemon

# Desktop
cd desktop && npm ci && npm test && npm run dist
```

Versioning and signing details live in [`docs/release.md`](docs/release.md).
Releases are rolling from the root `VERSION` file; no manual tag or upload is
needed.

## Tests

```bash
cd desktop && npm test
cd android && gradle testReleaseUnitTest --no-daemon
```

Desktop tests cover URL normalization and farm session-cookie parsing. Android
tests cover the shared URL normalizer. Both run before packaging in release CI.

## License

Apache-2.0.
