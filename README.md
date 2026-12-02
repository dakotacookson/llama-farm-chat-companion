# Llama Farm Chat Companion

Sideloadable **Android** and desktop (**Windows / Linux / macOS**) companion apps for the
[Llama RPC Farm](https://github.com/dakotacookson/Llama-RPC-Farm) Chat Assistant.

Both are thin GUI shells: they connect to your farm over LAN or Tailscale, load the farm UI
straight into the **Chat Assistant**, and hide the rest of the dashboard. The model, tools,
memory, agents, and files all stay on your farm.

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

Open **[Releases](https://github.com/dakotacookson/llama-farm-chat-companion/releases)**:

- **Android**: `llama-farm-chat-companion-<version>-android.apk` — sideload it.
- **Windows**: `...-win-x64-setup.exe` (installer) or `...-portable.exe`
- **Linux**: `.AppImage` or `.deb`
- **macOS**: `.dmg` or `.zip` (unsigned; right-click → Open the first time)
- **Raspberry Pi / ARM64 Linux**: `...-linux-arm64.AppImage` or `.deb` (64-bit OS)

Every push to `main` publishes a new immutable `release-<version>` plus a
moving `main-latest` pointer. Download from **Releases**; `SHA256SUMS.txt`
is attached to each release.

## Desktop UI

The desktop app is a single window:

- A local connection/setup screen, then the farm Assistant framed below a slim toolbar.
- Toolbar: **Chat** and **Theme**. The menu holds Connection settings, Reload farm,
  Open in browser, and Log out (plus standard Edit/View/Window menus and shortcuts).
- **Theme** opens the farm's own Settings → Theme panel, so every farm theme, light/dark
  variant, background, ribbon/glow/opacity setting, animation option, and the custom
  theme builder is available from the companion.
- The window remembers its size/position; loading, offline, and error states are handled
  in the shell.

Security/framing: the farm runs in a sandboxed `WebContentsView` with no Node/preload
access; the API key is attached to farm requests as a Bearer header (never written into
the page DOM), permissions are origin-scoped, external links open in your browser, and
certificate errors are never bypassed.

## Native terminal harness (desktop)

The desktop companion can be the Assistant's terminal instead of the farm's
Open Terminal Docker sandbox.

- Enable **Use this device as the terminal harness** on the connection screen.
- When enabled, the companion sets `farm_companion=1` for the farm origin and
  long-polls the farm for terminal jobs; `run_terminal` then executes on **this
  computer** (PowerShell on Windows, bash on Linux/macOS) and returns the output.
- Disable it to fall back to the farm's Open Terminal sandbox. Commands run
  locally only while the app is open and the harness is enabled.
- This is intentionally a trusted-device feature: model-generated commands run
  with your user account. Review the toggle text before enabling.
- Android keeps using Open Terminal (arbitrary native shells are not exposed).

## Connect

1. Make sure the farm is reachable on the same LAN/VPN (e.g. Tailscale `100.x.y.z`).
2. Enter the farm URL: `http://<ip>:8199` (or `https://...`).
3. Use either:
   - an **API key** (`sk-farm-...`) from the farm's Access tab, and/or
   - your **web login** (username/password).

The app stores the URL + key locally (Android: encrypted SharedPreferences; desktop:
Electron `safeStorage` when available). The key is never sent anywhere except your farm.

The app injects the key into the farm UI's local storage and opens the Assistant tab.
Login sessions use the farm's normal session cookie.

## Raspberry Pi / ARM64 Linux

The desktop companion also ships a **64-bit Linux ARM64** build for Raspberry Pi 4/5
(and other arm64 SBCs), mirroring the farm's arm64 support.

- Use a **64-bit** OS (Raspberry Pi OS 64-bit / Trixie or Bookworm). 32-bit armhf is
  not supported by the current Electron runtime.
- Download `...-linux-arm64.AppImage`, `chmod +x` it and run, or install the `.deb`:
  `sudo apt install ./llama-farm-chat-companion_*_arm64.deb`.
- A Pi is a GUI companion only (Electron's Chromium). On a headless Pi, use the farm
  web UI or an Android device instead. Tailscale on the Pi works the same way.
- An Android phone/tablet (ARM) uses the same universal APK — it has no native libs.
- Android menu (⋮): Back to chat, Farm theme settings, Connection settings, Reload,
  Log out. Framing and theme access match the desktop companion.

The main farm app's own ARM/Pi notes (engine RPC peers, arm64 prebuilts, glibc rules)
are separate; this repo only needs the 64-bit Electron runtime.

## Notes / limitations

- Prefer **Tailscale HTTPS**; plain HTTP is allowed for trusted LANs. Do not expose the farm
  to the public internet.
- Android may require enabling **Install unknown apps** for your browser/file manager.
- macOS builds are unsigned: Gatekeeper needs a right-click → Open first run. Windows
  SmartScreen may warn; choose "More info → Run anyway".
- This is a WebView wrapper. Blob-based downloads (some artifact exports) may not trigger a
  native download in every WebView; use the farm web UI for those if needed.
- The committed `android/keystore/companion.keystore` is a **public, debug-grade signing key**
  so sideloaded updates install over each other. It is not a secret and not for Play Store.

## Tests

```bash
cd desktop && npm test
cd android && gradle testReleaseUnitTest --no-daemon
```

Desktop unit tests cover URL normalization and farm session-cookie parsing;
Android tests cover the shared URL normalizer. CI runs both before packaging.

## Build

CI builds and publishes everything from `.github/workflows/release.yml`:

- **Android** — Java 17 + Gradle 8.7, `testReleaseUnitTest`, `assembleRelease`
- **Desktop** — Node 20 + electron-builder on Ubuntu, Windows, macOS, plus Linux ARM64

Pull requests run tests only via `.github/workflows/ci.yml`. See
[`docs/release.md`](docs/release.md) for versioning and release details.

Local:

```bash
# Android (requires Android SDK + JDK 17)
cd android && gradle assembleRelease

# Desktop
cd desktop && npm ci && npm run dist
```

Releases are rolling and versioned from the root `VERSION` file; no manual
tag or upload is needed. Merge to `main` (or run the release workflow
manually) and the next `release-<version>` is built and published.

## License

Apache-2.0.
