---
name: local-mode
description: Local mode of the Llama Farm Harness app — the Harness service, web UI and TUI that run on the user's own computer, offline-first, with no farm. Load before ANY change under local/ or to desktop/main-local.js, shell-local.*, preload-local.js, view-preload-local.js, lib/standalone.js, lib/service-download.js or lib/mode.js.
area: local
files:
  - local/
  - desktop/main.js
  - desktop/main-local.js
  - desktop/shell-local.html
  - desktop/shell-local.js
  - desktop/preload-local.js
  - desktop/view-preload-local.js
  - desktop/lib/mode.js
  - desktop/lib/standalone.js
  - desktop/lib/service-download.js
  - desktop/lib/harness-install.js
  - build-local.sh
  - build-local.ps1
---

# Local mode (offline-first)

The desktop app has two modes that are separate programs. **Farm mode**
(`desktop/main-farm.js`) is a thin client for a Llama RPC Farm. **Local mode**
(`desktop/main-local.js` + this `local/` folder) runs the whole Harness on the
user's computer: the service (`local/src`), its web UI (`local/ui`) and the
TUI (`local/tui`). `desktop/main.js` starts exactly one of them, from
`lib/mode.js`.

## The rule: local mode is offline-first

The local GUI and local TUI are meant to run with no internet and no farm.
**Do not add online features to local mode.** That means no:

- farm sign-in, pairing, sync, or "connect this to my farm" in local mode
  (switching to farm mode is the only bridge, and it restarts the app).
  The pairing, SSO and TLS routes copied from the farm stay in the code only
  so farm ports apply cleanly; `standalone.py` removes them at runtime. Farm
  sign-in features such as the companion SSO hand-off
  (`/companion/sso-done`) are never ported here;
- SSO, accounts, telemetry, cloud storage, remote fleets/machines, peers,
  LAN/VPN/Tailscale URLs, or anything that listens beyond 127.0.0.1;
- features that only work online. Things that *need* the internet once, like
  downloading a model, a component, the service itself, or a catalog
  snapshot, are fine; after that the feature must work offline.

Cloud harnesses (Claude Code etc. over ACP) and API providers stay available
because the user brings and signs in to them themselves; they are optional and
local mode must work without them.

When porting a change from the farm (`../Llama-RPC-Farm`), take only what works
locally and offline; skip farm-only parts (fleet, access/grants editor, sync,
gateway, peer agent). The farm repo is never changed from here.

## Keep the modes apart

- No shared data, settings, keys, chats or caches between modes. Farm mode
  keeps the companion's Electron profile; local mode uses its own profile
  (`<appData>/Llama Harness`) and its own data folder (`LlamaHarnessApp` /
  `llama-harness-app`, or the install folder the user chose).
- Nothing local runs, installs or downloads in farm mode: no service, no
  component installs, no Docker containers.
- Local names never collide with farm ones: service `llama-harness-service`,
  Qdrant on 6533/6534 (the farm companion's container uses 6433), Docker
  containers `llama-harness-*`, TUI settings in `llama-harness/`.
- One command: `lrf` opens the TUI for the current mode (`harness` is the farm
  TUI, `harness-local` the local one; `lib/harness-install.js` re-points
  `lrf` on every start). The local TUI is only ever the one built with this app.

## Where the service comes from

`lib/standalone.js` `resolveSidecar()`: `LLAMA_FARM_SIDECAR`, then the bundled
copy (`resources/sidecar`, from `build-local.*`), then the downloaded copy
(`lib/service-download.js`: this app version's release asset
`llama-harness-service-<os>-<cpu>.tar.gz` + `.sha256`, into
`<userData>/service/<version>/`), then a development checkout of `local/`
(with `local/.venv`). Never the farm repo.

## Must work on Windows, macOS and Linux

Every installer step and process launch has to handle all three (and arm64):
hidden consoles on Windows (`subprocess_hidden`), `.cmd` shims resolved by full
path, no POSIX-only calls without a guard, local disks only for the suggested
install folder, macOS signing and the microphone entitlement.

## Verify

```
cd local && .venv/bin/python -m pytest -q          # service
cd local/tui && go test ./... && go vet ./...      # TUI (cross-compile all 6 targets)
cd desktop && node --test                          # desktop, both modes
```
