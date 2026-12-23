# AGENTS.md — Llama Farm Harness

Public repo for the **Llama Farm Harness** clients for the
[Llama RPC Farm](https://github.com/dakotacookson/Llama-RPC-Farm) Harness.
This repo builds thin GUI clients; the models, tools, memory, and agents run on
the farm.

## Three-app map

- **Farm** (`../Llama-RPC-Farm`): FastAPI backend + web Harness/dashboard + Go
  TUI; owns models, board, agents, tools, memory, auth, state.
- **Companion** (this repo): Electron desktop + Android WebView clients; thin
  Harness shell, session/framing, native terminal harness, LSP, updates.
- **Site** (`../llama-rpc-farm-site`): static marketing/docs; docs come from the
  Farm repo and downloads from latest Farm/companion releases.

Cross-app changes to Harness/auth/terminal/board/framing/docs/downloads must be
checked in all affected repos; commit/push each repo separately.

## Layout

- `desktop/` — Electron app (Windows/Linux/macOS incl. Linux ARM64/Raspberry Pi).
  - `main.js` — window shell, farm `WebContentsView`, auth/session/cookies,
    navigation/permission hardening, window state, menus, native terminal harness.
  - `shell.html` / `shell.js` — local connection/setup UI, Chat/Theme toolbar,
    error/offline states.
  - `preload.js` — narrow `contextBridge` API for the local shell only.
  - `lib/companion.js` — shared companion framing CSS/JS (desktop + preview).
  - `lib/updater.js` — stable GitHub release check/download/install flow
    (Windows NSIS, Linux AppImage replacement, macOS/dmg + deb open).
  - `lib/lsp.js` — JSON-RPC language-server manager (symbols, definition,
    references, hover, diagnostics); one client per workspace/server.
- `android/` — Kotlin WebView app (universal APK; no native shell harness — an
  ordinary app can run only UID-sandboxed commands; system management needs
  root, ADB/Shizuku, device-owner, or an OEM API).
- `tools/preview-server.js` — proxies the farm and injects the companion
  framing for local/Playwright testing (see README). `--android` also
  simulates the native top bar and drawer footer; keep `ANDROID_CSS` /
  `ANDROID_JS` in sync with `activity_main.xml` and `MainActivity.kt`.
  - `MainActivity.kt` — WebView, framing injection, permissions/file chooser,
    menu, session handling.
  - `SetupActivity.kt` — URL + API key or web login, secure prefs.
- `.github/workflows/` — `release.yml` builds production `release-*` only from
  `main` and `stage-*` prereleases from `staging`; `ci.yml` tests PRs and
  `staging`. `promote-staging.yml` is the manual staging→main promotion gate.
- `VERSION` — floor for the rolling version line; `scripts/next_version.py`
  computes the next immutable release version.
- Android release signing uses the private keystore supplied through CI
  secrets; the old public debug key is retired. Debug-signed installs need a
  one-time uninstall/reinstall.

## Local mode (offline-first)

The desktop app has two separate modes, chosen on first launch (the connect
screen offers "Use local mode") and switchable from the menu, tray, or the
local Harness settings. Switching saves the choice and restarts the app.

- `desktop/main.js` starts **one** of: `main-farm.js` (this companion, talks to
  a farm) or `main-local.js` (runs the Harness on this computer). `lib/mode.js`
  stores the choice. The two never run together and share no data.
- `local/` is local mode's Harness service, web UI and TUI.
  **Read `local/agents/local-mode/SKILL.md` before changing anything local.**
  The local GUI and TUI are meant to run offline: do not add online features
  (farm sign-in/sync, SSO, telemetry, remote fleets, LAN listeners) to them.
- Farm mode must never start, install or download anything local.
- `lrf` opens the TUI for the current mode.
- `build-local.sh` / `build-local.ps1` build the app with local mode bundled,
  or (`--service-only` / `-ServiceOnly`) the service download for a release.

## Contract with the farm

- Clients set a server URL + API key or use the farm web login.
- Desktop companion sets `farm_companion=1` for the farm origin when its terminal
  harness is enabled and sends the effective local workspace on the WebSocket
  (HTTP poll fallback). The farm exposes `desktop_agent` / `desktop_agent_connected` /
  `desktop_agent_workspace` from `/api/assistant/config`; all desktop-agent
  features are gated on those fields.
- It long-polls
  `POST /api/assistant/companion/harness/poll` (long-poll, `timeout` query) and
  submits `POST /api/assistant/companion/harness/result`.
- Farm broker: `src/companion_harness.py`; detection/routing:
  `routes/assistant.py` (`_is_companion`, `_assistant_tool_specs`,
  `_execute_tool_text`). Main chat + sub-agents route `run_terminal` to the
  harness; Open Terminal is not used while the harness is active.
- Harness channel resilience: the WebSocket loop treats only a channel that
  stayed up ~20s as healthy (a flapping open/close keeps backing off), sends a
  proactive `{"type":"ping"}` every 15s for presence, falls back to the HTTP
  poll for at most 60s and then retries the WS, and kicks a reconnect after
  sleep/unlock/window focus or a 45s watchdog. Every 60s it also verifies the
  persisted login/session with `GET /api/auth/me`; a 401/403 refreshes the
  shared auth and forces a reconnect. Do not reset the backoff on a bare open
  event.
- Machine backends are not evicted while offline: the farm now reports offline
  companions (`include_offline`), keeps the selection on a transient timeout,
  and the TUI/TUI-local keep a saved `harness_id` selected (placeholder on the
  farm) instead of silently switching to Open Terminal.
- The farm UI is loaded into a sandboxed remote view with no preload/Node. The
  API key is attached by the main process (session header/cookie), never put in
  URLs or injected into the page.
- Keep cookie names, endpoint names, and job/result shapes compatible with the
  farm. If the farm changes Harness/terminal/theme contracts, update both.

## Framing

- The companion is chat-first. It hides the farm sidebar/nav and keeps the
  Harness active; the Theme action opens the farm's Settings → Theme panel.
- Desktop `main.js` injects the framing CSS into the farm view
  (`COMPANION_JS`). Android `MainActivity.companionJs` must stay in sync with it.
- Android has a native top bar with a Chat/Theme pill only. Connection,
  Reload, and Log out live in the Harness drawer footer via
  `companionActionsJs`/`LlamaCompanion`; keep the pill and desktop toolbar in
  sync and do not reintroduce a visible overflow button.
- Android downloads use `DownloadBridge` + `downloadJs`: blob/same-origin
  `a[download]` clicks are fetched in JS and streamed in base64 chunks to
  Downloads. Keep the bridge and JS in sync.
- Do not reintroduce a top toolbar row on desktop beyond Chat/Theme; the
  Windows/Linux native menu bar is hidden.

## Harness features the companion must keep compatible

- **Kanban board:** the Farm serves the board UI inside the Harness. Do not hide
  it in companion framing; narrow-window behavior must keep the board usable.
  Boards/cards/agent roles are farm-owned — never duplicate them in the client.
- **Agents addon + custom roles:** Agents tab and Access → Tools → Agents are
  farm pages/APIs. The companion only needs to keep the Harness framing, session
  headers, and endpoint paths compatible.
- **Board/agent lifecycle:** auto-dispatch, dependency gating, and restart
  resume are server-side. Do not add client-side schedulers or local state.
- **Endpoints:** `/api/addons/agents`, `/agents`, `/agents/k/<derived>`,
  `/api/assistant/board*`, `/api/assistant/agents*` are farm contracts. Keep
  auth/cookies and URL paths unchanged unless the farm migrates them.
- **Performance:** board agents may run heavy commands on the farm. Keep the
  companion UI responsive; no extra polling or duplicated Harness streams.

## Desktop plugins

- `desktop/lib/plugins.js` loads the farm-synced plugin cache
  (`userData/farm-plugins`); sources come from the farm Farm Addons plugin store,
  including OpenCode-style packages via `desktop/lib/opencode_adapter.js`.
- Plugins are trusted local Node code; only farm admins should install them.
- Plugin tools are exposed to the farm only in desktop-agent mode and go
  through the permission policy.

## Tests

Run and extend these before proposing a change:

```bash
cd desktop && npm test          # node:test — lib/util.js URL/auth-cookie helpers
cd android && gradle testReleaseUnitTest --no-daemon
```

- Desktop tests live in `desktop/test/`; pure helpers are in `desktop/lib/util.js`
  (URL normalization, origin, session cookie parsing) so they are testable
  without Electron. CI runs `npm test` in every desktop job.
- Android JVM tests live in `android/app/src/test/` (`CompanionUtilTest`); CI
  runs `testReleaseUnitTest` before building the APK.
- Add a regression test when changing URL validation, auth/cookie handling, or
  the harness job/result shapes. Keep the farm broker
  (`src/companion_harness.py`) contract in sync.

## Build / release

```bash
# Android (needs Android SDK + JDK 17); release APK
cd android && gradle assembleRelease --no-daemon

# Desktop
cd desktop && npm ci && npm run dist
```

Every push to `main` builds and publishes one immutable `release-<version>`
plus a moving `main-latest` pointer; versioning, assets, and signing are
documented in `docs/release.md`. The Windows local install can be refreshed by replacing
`win-unpacked/resources/app.asar` from a local `asar pack` of the desktop files
(keep `package.json` `main: main.js`).

## Verification

- `node --check desktop/main.js desktop/preload.js desktop/shell.js \
    desktop/lib/companion.js tools/preview-server.js`
- Android: Gradle compile via CI (syntax errors fail the APK workflow).
- Smoke test: `/api/version`, setup/login, Harness loads, Theme opens farm
  Settings → Theme, and harness terminal commands return output.
- Do not bypass certificate errors or disable `webSecurity`/sandbox.

## 2026-12-02 transport/plugin/Android update

- **WebSocket harness:** `desktop/main.js` connects to
  `/api/assistant/companion/harness/ws` with `harness_id`, `harness_name`, and
  effective workspace. Jobs arrive as `{type:"job"}`, results go back as
  `{type:"result"}`, and farm events as `{type:"event"}`. After repeated WS
  failures it falls back to the HTTP poll/result contract. Keep both paths.
- **Workspace:** blank workspace now means the user home. The companion menu has
  **Choose workspace…** and **Use home folder as workspace**; both restart the
  harness so the farm sees the new path. Paths are sent with each poll/job.
- **Plugins:** sync farm bundle into `userData/farm-plugins`; locally install
  declared deps with `--ignore-scripts`, sanitize `workspace:`/dev/peer fields,
  skip `@opencode-ai/sdk` + `@opencode-ai/plugin` deps, and provide shims.
  Adapter supports function-style plugins, tools, commands, agents, providers,
  storage, session IDs, context/prompt hooks, `tool.execute.before/after`, core
  events, toasts, and worktree events. OpenCode runtime is not required.
- **Artifacts:** `artifacts_list`, `read_many`, `delete_path`, and
  `delete_paths` harness ops; listing cached 5s. Farm lists companion artifacts
  alongside sandbox artifacts and can batch delete/ZIP them.
- **Android:** `onResume` calls `window.farmCompanionResume()` to refresh chats,
  current messages, harness state, tasks, artifacts, and agents. Android is a
  WebView only — no native shell harness.
- **Security/repo:** companion `main` is protected like the farm (PR, 1 review,
  CODEOWNERS, linear history, no force-push/delete). Keep release workflow
  green; failures from macOS runner capacity are infrastructure, not code.
- **Tests added/expanded:** plugin shims/function plugins/events/toasts, terminal
  shell selection, node runtime asset mapping, VCS worktree path normalization,
  effective workspace default. CI runs Linux/macOS/Windows.


## 2026-12-03 LSP and staging

- **LSP:** `desktop/lib/lsp.js` is a dependency-free JSON-RPC client over
  stdio. It auto-detects `typescript-language-server`, `pyright-langserver`,
  `gopls`, `rust-analyzer`, and `clangd`; supports document/workspace symbols,
  definition, references, hover, and diagnostics. Farm tool ops are
  `lsp_symbols`, `lsp_workspace_symbols`, `lsp_definition`, `lsp_references`,
  `lsp_hover`, `lsp_diagnostics`. Missing servers return an install hint.
  `stop()` must never write to a dead stdin (Windows EPIPE regression).
- **Tests:** `desktop/test/lsp.test.js` uses
  `desktop/test-fixtures/fake-lsp.js`; `tools/coding-eval.js` scores outline/
  symbol/reference behavior. CI `node --check` includes `lib/lsp.js`.
- **Staging:** push `staging` builds a `stage-*` prerelease with APK/desktop
  installers and never creates `release-*` or moves `main-latest`. Test the
  downloaded installers, then run **Promote staging to main**. See
  `docs/staging.md`.
- **License:** AGPL-3.0-only.


## 2026-12-03 desktop update button

- Toolbar **Update** button + menu **Check for updates…** call
  `update:run` → `lib/updater.js`.
- Stable channel only (`/releases/latest`); stage prereleases are ignored.
- Windows installer runs detached with `/S`, then app quits for replacement.
- Linux AppImage replaces `$APPIMAGE` after a short delay and relaunches.
- macOS dmg and Linux deb open the OS installer flow.
- Android remains sideload-only.


## App icon

Use the farm's custom llama logo everywhere: `desktop/build/icon.png` /
`icon.ico` / `icon.icns`, `desktop/assets/logo.png` in the shell, and Android
`mipmap-*/ic_launcher.png` via `@mipmap/ic_launcher`. Do not fall back to the
default Electron icon or the old chat-bubble SVG.


## 2026-12-03 assistant gate screen

- After the farm view loads, `checkHarnessAccess()` calls
  `/api/auth/me` in the farm session. If `features.assistant === false`,
  `showBlocked()` removes the farm view and shows the local blocked page.
- The blocked page is not an API error: it explains that the key needs Chat
  assistant access and offers Retry + Connection settings.

## 2026-12-05 ACP harness backends

- `desktop/lib/acp.js` detects installed ACP agents (`claude-agent-acp`, `codex-acp`,
  `opencode acp`) passively (`--version` only; never logs in, reads credentials, or
  starts sessions) and exposes `AcpBridge` (no shell, env allowlist).
- On WS/poll registration the companion sends a `backends` query param (URL-encoded
  JSON). Job kinds: `backend_probe`, `backend_session_new`, `backend_session_attach`,
  `backend_prompt`, `backend_cancel`, `backend_permission_response`,
  `backend_session_close`. ACP frames stream back as `{type:"job_event", id, event}`.
- `start()` awaits `initialize`; `newSession` resolves with the ACP session result
  (session id). `respondPermission` sends `cancelled` when `optionId` is empty.
- Do not add credential sharing/relay or auto-approval here; approvals are routed
  to the farm, and only the user's explicit Full bypass auto-approves.

## 2026-12-06 security hardening (fix/security-hardening)

- **Pairing links only propose.** `llamafarm-companion://connect` links show a
  confirm dialog naming the exact origin (desktop `confirmPairLink`, Android
  `handleDeepLink`); the exchange result can never move the app to another
  origin (`sameOriginUrl`), and links never enable the terminal harness or set
  a workspace.
- **Updates are signature-checked.** `desktop/lib/updater.js` refuses any
  installer not listed in an Ed25519-signed `SHA256SUMS.txt` (key built in as
  `RELEASE_PUBLIC_KEY`; a test keeps it equal to `release-signing-public.pem`).
  Release CI must keep publishing `SHA256SUMS.sig`.
- **First certificate needs confirmation.** OS-trusted certificates are
  verified normally (not pinned); a self-signed farm cert is pinned only after
  the user confirms its fingerprint (desktop `confirmFirstCertificate`,
  Android `confirmFingerprint`).

## 2026-12-23 single sign-on in farm mode

- SSO cannot finish inside the app: providers refuse embedded views, and the
  app sends other sites to the system browser. A farm "Sign in with …" link
  (`/api/auth/sso/<id>/start`) is opened in the browser instead with
  `next=/companion/sso-done` (`ssoBrowserUrl` in `desktop/lib/util.js`,
  `CompanionUtil.ssoBrowserUrl` on Android). After sign-in the farm turns the
  browser session into a one-time pairing link (`/companion/pair?code=…`), and
  the app asks the user to confirm it as for any pairing link.
- The apps open the farm with `?companion=1&sso=browser` (`companionFarmUrl`,
  `CompanionUtil.companionUrl`); `sso=browser` tells the farm login page to
  show the SSO buttons (older apps get a "sign in in your browser, then pair"
  hint instead, because they would send the provider page out without the
  farm's state cookie).
- Farm side: `routes/assistant.py` `companion_sso_done` and the login page's
  `_loginRenderSso`. Keep the start path, `next` value, `sso=browser` flag and
  pairing link shape in sync with it.
- Local mode has no sign-in of any kind; never port this there.
