# Llama Farm Harness

[![Release](https://img.shields.io/github/v/release/dakotacookson/llama-farm-chat-companion?style=flat-square)](https://github.com/dakotacookson/llama-farm-chat-companion/releases)
[![CI](https://github.com/dakotacookson/llama-farm-chat-companion/actions/workflows/ci.yml/badge.svg)](https://github.com/dakotacookson/llama-farm-chat-companion/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/dakotacookson/llama-farm-chat-companion?style=flat-square)](LICENSE)

**The Harness, in your pocket and on your desktop.** Native-feeling
companion clients for the [Llama RPC Farm](https://github.com/dakotacookson/Llama-RPC-Farm)
Harness — Android, Windows, Linux (including Raspberry Pi), and macOS.

The companions are deliberately thin: they connect to your farm over LAN or
Tailscale, load the Harness, and hide the rest of the dashboard. Models,
tools, memory, agents, files, and access control stay on the farm.

**Main app:** [Llama RPC Farm](https://github.com/dakotacookson/Llama-RPC-Farm)
· [Farm releases](https://github.com/dakotacookson/Llama-RPC-Farm/releases)
· [Farm quick start](https://github.com/dakotacookson/Llama-RPC-Farm#quick-start)

## Harness

The companion is a window into the same per-key Harness as the farm web UI:
chat, vision, audio dictation, document memory, Skills, MCP tools, artifacts,
todos, and sub-agents.

<p align="center">
  <img src="docs/img/assistant-chat.png" alt="Harness with tool traces, memory, and sub-agents" width="90%">
</p>

### Tools and MCP

Choose exactly which Skills and MCP servers are offered to the model for this
conversation. The tool list and descriptions come from the farm; nothing is
bundled or executed in the companion.

<p align="center">
  <img src="docs/img/assistant-tools.png" alt="Harness Tools panel with Skills and MCP servers" width="320">
</p>

### Skills

Agent Skills are scoped per access key. Enable only the ones this chat should
see; the model gets the selected names and descriptions in its system prompt.

<p align="center">
  <img src="docs/img/assistant-skills.png" alt="Harness Skills picker" width="320">
</p>

### Language server code intelligence

When a companion workspace is connected, the Harness can use real LSP
servers for symbols, definitions, references, hover, and diagnostics
(TypeScript/JavaScript, Python, Go, Rust, C/C++). Missing language servers
return an install hint. Regex outline/symbol/reference tools remain as fallback.

### Sub-agents

Independent subtasks can run as background sub-agents on the farm, with their
own context and tool loop. The Agents panel shows live status, slots, context
usage, and completed reports.

<p align="center">
  <img src="docs/img/assistant-agents.png" alt="Harness Agents panel with sub-agent cards" width="320">
</p>

### Cloud harnesses (ACP)

The companion can host external coding agents and bridge them to the farm over
ACP: **Claude Code**, **Codex**, **Cursor**, **Kiro**, **GitHub Copilot**,
**Antigravity**, and **OpenCode**. Install and sign in with each vendor's own
CLI on the machine that will run it; the companion detects the adapter and
advertises only what is installed **and** backed by its CLI.

- The farm shows each active harness as its own provider in the model picker,
  discovers the model list from the agent, and streams the same transcript.
- Each host uses its own credentials. The companion never copies credentials to
  the farm, and the farm never relays one login between users.
- Selected Skills, MCP upstreams, farm tools, delegation policy, and chat
  history are passed into new ACP sessions so the external agent has the same
  context as the Harness.
- Harnesses are granted per access key. If a host goes offline the farm can use
  another configured host; if none is usable the turn refuses explicitly.
- Windows npm shims (`.cmd`) are launched through the command shell, which is
  required for adapters such as `claude-agent-acp`/`codex-acp`.

### Optional Ollama Cloud

The Harness can use local farm models or an admin-configured Ollama Cloud
provider. Cloud models are granted per access key, grouped under **Cloud** in
the pickers, and the key stays in the farm's secrets vault.

<p align="center">
  <img src="docs/img/assistant-cloud.png" alt="Harness settings: optional Ollama Cloud provider" width="65%">
</p>

## Download

Open **[Releases](https://github.com/dakotacookson/llama-farm-chat-companion/releases)**.
Every merge to `main` publishes an immutable `release-<version>` plus a moving
`main-latest` pointer; each release includes `SHA256SUMS.txt` and a manifest.

| Platform | Asset | Notes |
| --- | --- | --- |
| Android | `llama-farm-chat-companion-<version>-android.apk` | Universal APK, Android 7+, private release signing |
| Windows | `...-win-x64-setup.exe` / `...-portable.exe` | Installer or portable |
| Linux x64 | `...-linux-x86_64.AppImage` / `.deb` | AppImage or Debian package |
| Linux arm64 | `...-linux-arm64.AppImage` / `.deb` | Raspberry Pi 4/5, 64-bit OS |
| macOS | `...-mac-arm64.dmg` / `.zip` | Apple Silicon; Developer ID signed + notarized |

The Android APK is signed with the private project release keystore supplied
through GitHub Actions secrets. Existing installs from the old debug-signed
line require a one-time uninstall/reinstall. It is not intended for Play Store
distribution.

## Harness access

If the signed-in key does not have the Harness permission, the companion
shows a clear **Chat access not enabled** page with Retry and Connection
settings actions instead of loading the farm dashboard or showing API errors.

## Desktop updates

Windows, macOS, and Linux builds have an **Update** button in the companion
toolbar and **Companion → Check for updates…** in the menu. It checks the latest
stable GitHub release, downloads the matching installer, and starts the
platform update flow. Before anything is written to disk or run, the installer
must match its entry in the release's `SHA256SUMS.txt`, and that file must
carry a valid Ed25519 signature (`SHA256SUMS.sig`) from the release key built
into the app (`release-signing-public.pem`). Otherwise the update is refused.

- Windows: runs the NSIS setup silently, then closes and reopens the updated app.
- Linux AppImage: replaces the running AppImage and relaunches.
- Linux `.deb` / macOS `.dmg`: opens the installer/dmg for the OS prompt.

Android remains manual sideload-only.

## Desktop UI

The desktop app is a single window:

- A local connection/setup screen, then the farm Harness framed below a
  slim Chat/Theme toolbar.
- **Chat** returns to the Harness; **Theme** opens the farm's Settings →
  Theme panel, including theme variants, backgrounds, ribbon/glow/opacity,
  animations, and the custom theme builder.
- The menu holds Connection settings, Reload farm, Open in browser, Log out,
  and the standard Edit/View/Window menus and shortcuts.
- Window size and position persist; loading, offline, and error states are
  handled in the shell.

## Local wrapped preview

Test the exact wrapped Harness UI without installing the Electron/Android
shell:

```bash
cd desktop
npm run preview -- --farm http://127.0.0.1:8199 --port 8200
# simulate the Android native top bar/pill and drawer actions:
npm run preview -- --android --farm http://127.0.0.1:8199 --port 8200
```

Open `http://<this-machine>:8200` (the preview binds `0.0.0.0` by default so
other LAN machines can reach it; pass `--host 127.0.0.1` to keep it local).
Log in, then use the browser device toolbar or Playwright. The preview server proxies the farm and injects the same framing
CSS/JS as the desktop shell, so phone/tablet layouts (for example a Galaxy S24
at `360x780`) behave like the companion instead of the raw farm dashboard.

## Android UI

- A native **Chat | Theme** pill sits above the WebView, matching the desktop
  toolbar. Theme opens the farm's Settings → Theme panel.
- There is no visible **⋮** menu. **Connection settings**, **Reload**, and
  **Log out** live in the Harness drawer footer.
- Android **Back** from Theme returns to Chat; Back in Chat follows WebView
  history and then exits.
- The Harness's Chats/Tools/Artifacts/Agents panel is a modal drawer:
  hamburger, scrim, edge swipe, and hardware Back all work.
- Artifact/blob downloads stream through a native bridge into Android
  **Downloads** (MediaStore on Android 10+) instead of being dropped by the
  WebView.

## Desktop agent workspace (desktop)

Choose a **local workspace** on the connection screen. When the harness is
enabled, the Harness gets gated file tools (`read`, `glob`, `grep`, `edit`,
`write`, `patch`) that operate only inside that folder. Web and Android clients
never receive these tools. Leave the workspace blank for chat-only use.

### Agent profiles and commands

Desktop-agent sessions include an agent-profile picker (Build, Plan, Explore,
Review, or custom) and a `/command` menu. Profiles can change the system
prompt, model, step budget, and permissions.

### Plugins and hooks

Desktop plugins are **farm-managed**. Add them under the farm’s Farm Addons →
Plugins store; connected companions sync that catalog and execute the code
locally. A plugin can add tools (namespaced `plugin_<id>_<tool>`), commands,
agents, providers, and `beforeChange` / `afterChange` / `beforeCommand` /
`afterCommand` hooks. Plugin tools go through the desktop permission policy.
The companion checks for Node.js + npm on startup. If they are missing, the
setup screen shows **Install Node.js**; the button downloads the official Node
runtime for this OS/CPU into the app data folder (no admin rights). Android only
uses the companion app and does not need a local Node runtime.

Farm admins can also install npm packages from the OpenCode catalog; the farm
fetches the package and each companion installs its dependencies locally with
its own Node/npm, so native modules match the machine.

Plugin zips may also be **OpenCode-style packages** (`package.json` + `main`
exporting `setup(ctx)`). The companion ships compatibility shims for
`@opencode-ai/plugin` and `@opencode-ai/sdk`, so OpenCode itself is not
installed or required. The companion provides a compatibility subset:
`ctx.tool.transform`, `ctx.agent.transform`, `ctx.provider.transform`,
`ctx.session.hook("context"|"prompt")`, `ctx.storage`, plugin commands,
function-style `event` hooks, `tool.execute.before/after` events and hooks,
session/message/permission/file events, worktree events, and native toasts from
`client.tui.showToast`. Full TUI/runtime features
and packages with uninstalled npm dependencies are not supported. Installing OpenCode separately does not extend
this adapter.
Plugins run as local Node code with the companion's privileges — only install
trusted plugins from the farm. `plugins_disabled` in the companion config can
disable IDs; plugin tools time out after `timeout_ms` (default 60s).

### Companion polish

The desktop menu can open the selected workspace folder, and completed desktop
writes/edits/plugin jobs raise a native notification when the window is not
focused.

### Workspace browser, diffs, notifications

Desktop agent tools include git status/diff and a read-only workspace browser.
Completed desktop jobs raise a native notification when the window is
unfocused. Android saves downloads through MediaStore and posts a notification
with a Share action.

### Plugin providers

A trusted desktop plugin may export OpenAI-compatible `providers` with a base
URL, key, models, and context. They are merged into the Harness only while
the harness is connected.

## Native terminal harness (desktop)

The desktop companion can be the Harness's terminal instead of the farm's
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
- Android keeps using Open Terminal; the companion does not expose a local
  shell. Android apps can run commands only inside their own UID sandbox
  (`/system/bin/sh`, app-private storage). Managing the Android system itself
  needs root, ADB/Shizuku, device-owner, or an OEM API — not a normal app.

### Pairing QR

The farm User tab can show a single-use QR/deep link. The link carries the farm
HTTPS URL, one-time pairing code, and TLS fingerprint. The companion exchanges
the code, stores the returned key, pins the certificate, and opens the paired
farm. If the app is not installed, the pairing page offers the download.

## Use locally (no farm)

On first launch, choose **Use locally** to run the Harness on this computer:
no farm and no login. You need an OpenAI-compatible model provider (a cloud
API, Ollama, LM Studio, or any compatible server), which you add in Harness
Settings → Providers. Chats, memory, boards and automations stay in a
private profile:

| OS | Profile folder |
|---|---|
| Linux | `$XDG_CONFIG_HOME/llama-farm-standalone` (default `~/.config/...`) |
| macOS | `~/Library/Application Support/LlamaFarmStandalone` |
| Windows | `%APPDATA%\LlamaFarmStandalone` |

Set `LLAMA_FARM_DATA_DIR` to move it. Harness Settings → **Local** covers
diagnostics, backups and restore, offline catalogs, and optional vector
memory (Qdrant in Docker, installed only when you confirm).

**Connect and sync later:** use `/login` or Connect to a farm, and keep
*Keep working on this computer and sync* checked. Your local data,
including saved provider keys, goes to your farm account, and the farm
account's data comes to this computer. After that it syncs in the
background, and edits made offline go up on the next connection. When the
same thing was changed in both places, the newest change wins and the other
version is kept under Settings → Local → Conflicts. The terminal Harness
(`lrf --local`, `/login`, `/sync`) shares the same profile.

## Connect

1. Make sure the farm is reachable on the LAN/VPN, for example Tailscale
   `100.x.y.z` on port `8199`.
2. Open the companion and sign in with your farm username/password, or use a
   farm pairing QR/deep link. Manual API-key and fingerprint fields were
   removed from the normal setup UI.
3. Self-signed farms are trusted on first successful HTTPS login and pinned
   afterward. The resulting API key is fetched automatically.

The URL and key are stored locally — Android uses encrypted
SharedPreferences; desktop uses Electron `safeStorage` when available. The TUI
and companion share login state through `llama-farm/auth.json`; logging into
either one authenticates the other.

## Security and framing

- The farm runs in a sandboxed desktop `WebContentsView` with no
  preload/Node access.
- The API key is attached by the native shell as a Bearer header/cookie; it is
  never written into the page DOM or URLs.
- Permissions are origin-scoped and external links open in your browser.
- Certificates the OS already trusts are verified normally and not pinned. A
  self-signed farm certificate is trusted on first use only after you confirm
  its SHA-256 fingerprint in a dialog (pairing links carry the pin, so they skip
  the dialog). It is then pinned, and mismatches are rejected.
- Android uses the farm's normal session cookie and encrypted local storage;
  its deep link carries the one-time pairing code and TLS pin.
- Prefer Tailscale HTTPS. Do not expose the farm directly to the public
  internet.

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

# macOS without a Developer ID certificate (local self-signed fallback)
cd desktop && npm run dist:local
```

On macOS, `npm ci` clears the quarantine attribute from the downloaded Electron
binary. A plain `npm run dist` without a Developer ID certificate still produces
an app that Sonoma's AMFI/XProtect will refuse to launch — use
`npm run dist:local`, which creates a local trusted code-signing certificate
(sudo required once), signs the nested helpers/frameworks, strips quarantine,
and verifies the bundle. See
[`docs/release.md`](docs/release.md#building-on-macos-without-a-developer-id).

Versioning and signing details live in [`docs/release.md`](docs/release.md).
Releases are rolling from the root `VERSION` file; no manual tag or upload is
needed.

Release checksums are signed. Verify before installing:

```bash
openssl pkeyutl -verify -rawin -pubin \
  -inkey release-signing-public.pem \
  -sigfile SHA256SUMS.sig -in SHA256SUMS.txt
sha256sum -c SHA256SUMS.txt
```

## Tests

```bash
cd desktop && npm test
cd android && gradle testReleaseUnitTest --no-daemon
```

Desktop tests cover URL normalization and farm session-cookie parsing. Android
tests cover the shared URL normalizer. Both run before packaging in release CI.

## License

AGPL-3.0. See [LICENSE](LICENSE) and the supplemental installer notice in
[EULA.md](EULA.md). If the EULA and AGPL conflict, the AGPL controls.

## Android signing

Release APKs are signed with a private project release keystore supplied through
GitHub Actions secrets. The old debug key is no longer used. Rotating away from
debug-signed packages requires a one-time uninstall/reinstall. Maintainers must
keep an offline backup of the release keystore; losing it makes future in-place
Android updates impossible.

## Code signing

The companion release workflow signs release artifacts with Developer ID /
Authenticode certificates supplied through repository secrets:

- Windows: `WINDOWS_CSC_LINK`, `WINDOWS_CSC_KEY_PASSWORD`
- macOS: `MACOS_CSC_LINK`, `MACOS_CSC_KEY_PASSWORD`, `APPLE_ID`,
  `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`

macOS desktop releases use all five macOS secrets when present; without
them the macOS job is skipped and the other platforms still publish, rather
than shipping an unsigned Gatekeeper-blocked `.dmg`. Windows remains
optional, and companies can deploy internal trust via MDM.

If macOS reports **"notarization indicates this code has been revoked"**,
the fix is a new signed release (rotate the Developer ID certificate and
`MACOS_CSC_LINK` if `notarytool` reports it revoked). Re-signing or
clearing quarantine on an already-downloaded app does not clear a revoked
notarization ticket. See [`docs/release.md`](docs/release.md#macos-app-is-damaged--notarization-revoked).

## Tray and autostart

Closing the companion window keeps the machine backend connected in the tray.
Use the tray or Companion menu to reopen it, change connection settings, toggle
start-at-login, or quit permanently. On first launch the companion asks whether
to start automatically when you sign in.

## Acknowledgements

### Thank you, OpenCode

The Harness TUI and the companion chat experience owe a huge debt to
**[OpenCode](https://opencode.ai)** and its terminal harness. OpenCode was the
single biggest design inspiration for this project. Its calm terminal-first
workflow, focused composer, session-first navigation, command palette, theme
language, streaming thinking blocks, and clear tool activity showed us what a
modern agent harness should feel like.

We did **not** copy, vendor, or bundle OpenCode source code. Llama RPC Farm is
an independent implementation, but its Harness UX would not exist in this shape
without OpenCode's example. Thank you to the OpenCode team, contributors, and
community for building something worth learning from and for pushing the
terminal-agent experience forward.


## Recent companion capabilities

- HTTPS login-only setup with confirmed certificate trust-on-first-use, automatic key
  fetch, and shared auth with the TUI.
- HTTPS-aware QR/deep-link pairing with a one-time pairing code and TLS pin.
- Provider catalog in the farm Harness: Ollama Cloud, OpenRouter, OpenAI,
  DeepSeek, Qwen, Gemini, OpenCode, Anthropic (farm-managed bridge), plus
  per-model contexts and per-key provider settings.
- Skills/prompts can be created from scratch or imported unchanged from local
  files/folders; imports handle Windows zips, CRLF/BOM, and non-strict YAML.
- Interleaved assistant text/tool order is preserved in history.
- Chat lists show the backend machine/workspace; deletion is local-first and
  syncs to every client. Refreshing starts a fresh local chat without creating
  an empty server chat.
- Persistent WebSocket harness with automatic HTTP fallback and a heartbeat
  watchdog that reconnects stale sockets.
- Workspace defaults to home; change it while connected from the Companion menu.
- Per-chat workspace/harness restore on the farm side.
- OpenCode-style plugins without OpenCode installed: local shims for
  `@opencode-ai/plugin` and `@opencode-ai/sdk`; function-style plugins, commands,
  session IDs, core events, toasts, tool hooks, and worktree events.
- Companion `artifacts/` files appear in the Harness Artifacts tab alongside
  sandbox artifacts, with batched delete and ZIP download.
- Android refreshes chats/messages/harness/tasks/artifacts/agents on resume.
- Batch chat deletion and safer first-message persistence on Android.

## Harness terminal command

![LRF Harness terminal welcome](docs/screenshots/lrf-welcome.png)

Desktop installers bundle the matching `harness` TUI (short alias **`lrf`**) for
the platform. The companion Update button installs the new bundle, and the next
companion start compares hashes and refreshes the installed TUI automatically. On launch the companion installs that bundled binary to
`~/.local/bin/harness` plus the `lrf` alias (Windows:
`%LOCALAPPDATA%\Programs\Harness\harness.exe` plus `lrf.exe`) and adds the
folder to your shell PATH. It no longer needs to download `harness` from the
farm release. A release download remains only as a fallback if the bundled
binary is missing.

The companion version is independent from the farm app version, so the bundled
TUI is **pinned**: at build time `scripts/fetch-harness.js` records the chosen
farm release (`tag`, `asset`, `sha256`) in `resources/harness/manifest.json`,
and the runtime installer copies that bundled binary or, if it is missing,
downloads exactly the pinned tag (verified against the recorded checksum)
instead of whatever the farm publishes later. Builds prefer the newest stable
farm release and only fall back to a staging prerelease when no stable release
carries the asset. Pin a specific farm tag with the release workflow's
`harness_tag` input, or `HARNESS_TAG=release-3.0.8 node scripts/fetch-harness.js`.

![LRF Harness chat with tool cards](docs/screenshots/lrf-chat.png)

![LRF Harness expanded tool output](docs/screenshots/lrf-chat-tools.png)


