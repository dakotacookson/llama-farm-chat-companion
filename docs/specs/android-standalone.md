# SPEC-ANDROID-STANDALONE-001

**Feature:** Standalone (local-first) Android Harness
**Parent:** SPEC-COMPANION-STANDALONE-MODE-001 (desktop; phases 1–11 done)
**Status:** REJECTED for now — Android remains connected-only. Standalone Android parked. See §0 decision.
**Product:** Llama Farm Harness, Android

---

## 0. Decision (2026-12-06)

**Android stays connected-only.** The standalone Android app is parked, not built.

Reasons:

- The phone is online almost all the time; offline-first matters more for laptops.
- A phone still needs a model provider over the network, and if it has network it can usually reach the farm over Tailscale/LAN.
- On-device Python + native wheels, APK size, foreground-service limits, and missing terminal/desktop tools make the cost/risk high for a reduced Harness.
- Qdrant/Obsidian do not need to run on the phone: source text syncs, and each side re-indexes locally.

Cheap improvement kept for the connected app: when the farm is unreachable, show the last-loaded chats read-only and queue new messages for reconnect.

Everything below is retained as scoping/history if the decision changes.

## 1. Summary

The Android app today is a thin client: `SetupActivity` stores a farm URL +
key and `MainActivity` shows the farm's web UI in a WebView. It does nothing
without a farm.

This spec adds the desktop's model to Android: **Use locally** (a private
on-device Harness, no farm, no login) and **Connect and sync** (the local
profile syncs with a farm account, newest change wins, works offline), using
the same sync protocol the desktop already speaks
(`POST /api/assistant/sync`, `sync_core`), so a phone, a laptop and the farm
all converge on one user's data.

## 2. Goals

1. First run offers *Use locally* / *Connect to a farm*, like desktop (§4.3
   of the parent), with `/login` available later.
2. Local mode works with no network except the user's model provider.
3. Same GUI 1:1: the farm Harness web UI rendered from the on-device server,
   so there is one UI codebase (user requirement: match existing design).
4. Sync = desktop §9.1 semantics, same farm endpoint, no farm changes.
5. Connected-only mode (today's app) keeps working unchanged.

## 3. Non-goals

- No on-device LLM inference (same as desktop: provider required).
- No Docker, Qdrant or Open Terminal on the phone. File memory + FTS only;
  vector memory comes from the farm after sync.
- No shell/terminal tools and no desktop-agent file tools outside the app
  sandbox.
- No iOS (separate decision).

## 4. What Android changes versus desktop

| Concern | Desktop | Android |
|---|---|---|
| Runtime | PyInstaller sidecar | Embedded CPython in the APK (option A) |
| Process life | Child process / detached | Foreground service while the UI is open; WorkManager job for background sync (15 min minimum, network-constrained) |
| Loopback server | Random port + launch token | Same; the WebView sends the token via `shouldInterceptRequest` header injection, never a URL query |
| Secret storage | OS keychain (phase 10) | Android Keystore-wrapped vault key (androidx.security / `KeyGenParameterSpec`), passed to Python via env, never written in plaintext |
| Capabilities | standalone mask | standalone mask **plus** `terminal`, `desktop_agent`, `docker` off (new `FARM_PLATFORM=android` mask in `standalone.py`) |
| Data dir | XDG / AppData | `Context.filesDir/llama-farm-standalone` (app-private, excluded from auto-backup except an explicit export) |
| Pairing | Sign-in form, pin confirm | Same flow in `SetupActivity`; pin confirmed in a native dialog, then passed to `/api/standalone/sync/pair` |

## 5. Options

**A. Embed the Python Harness (recommended, gated by §6).** Package the
standalone subset of the farm app with an Android Python runtime (Chaquopy
or BeeWare Briefcase), run uvicorn on loopback inside a foreground service,
and point the existing WebView at it. *Pros:* one implementation of Harness
logic, memory, sync and UI; every desktop test applies. *Cons:* APK size
(the desktop sidecar is ~660 MB unpacked today; a trimmed Android subset
must be far smaller); native wheels must exist for Android (see §6); cold
start time.

**B. Kotlin re-implementation of a sync-compatible subset.** Chats, memory
notes, todos and settings stored natively and synced with the same
protocol; the UI is native or a reduced web bundle. *Pros:* small and fast.
*Cons:* a second implementation of Harness behaviour that will drift; tools,
agents, board and automations would be missing or re-done; breaks
"design 1:1".

**C. Thin client to a desktop sidecar on the LAN.** Not standalone (needs
the laptop running); rejected for this spec. It may still be useful later as
"use my laptop's local Harness".

Recommendation: **A**, with **B-lite** (chats + sync only) as the fallback
if the spike fails on size or native dependencies.

## 6. Gating spike (do first, ~1 week)

Each item has a pass bar; failing any one moves to B-lite.

1. **Runtime license.** Confirm Chaquopy's (or Briefcase's) license allows
   shipping in this app (the companion is AGPL-3.0-only).
2. **Native wheels for arm64-v8a and x86_64:** `pydantic-core` (Rust; not
   in Chaquopy's index, so community or self-built wheels are needed),
   `cryptography`, `numpy`, `onnxruntime` (optional: only for the local
   embedder and reranker, which already have lexical/provider fallbacks),
   `tokenizers` (optional), and `sqlite3` with FTS5. Pass: the FastAPI app
   imports and serves `/api/assistant/config` on a device.
3. **Trimmed dependency set.** Mark farm-only imports (swap, rpc, llama.cpp
   installers, hf downloads, litellm) as lazy, so the Android build doesn't
   import them. Pass: APK under 150 MB and cold start under 4 s on a
   mid-range device.
4. **Sync parity.** Run `tests/test_sync.py` against the on-device runtime
   (instrumented test), then pair with a farm and pass the S2/S3/S7 steps
   of the desktop matrix.

## 7. Phases (after the spike passes)

1. `FARM_PLATFORM=android` capability mask; lazy farm-only imports; mobile
   requirements set; license inventory run for it (phase 10 tool).
2. APK packaging of the runtime and the standalone subset; foreground
   service; loopback port and token; WebView header injection.
3. `SetupActivity`: *Use locally* / *Connect to a farm* (keep the existing
   connect flow); `/login` and `/local` deep links as on desktop.
4. Keystore-wrapped vault key; app-private data dir; export/import backup
   via the Storage Access Framework (reusing the `/api/standalone/backups`
   API).
5. Pairing UI with native pin confirmation; WorkManager background sync;
   a sync status notification channel (offline guidance, conflicts).
6. Instrumented tests: the S1–S7 matrix on an emulator against
   `tests/e2e/sync_farm.py`.
7. Release: signing (existing `release-signing-public.pem` flow), size
   budget check, Play data-safety form (no data leaves the device unless
   paired).

## 8. Acceptance criteria

- **A1** Fresh install, airplane mode: *Use locally*, add a provider, chat,
  save memory, create a todo and a board card.
- **A2** Sign in with *keep local + sync*: local data appears on the farm
  and farm data on the phone (the S2 rules).
- **A3** Edits made offline on the phone sync on the next connection; the
  newest wins against desktop and farm edits; losers are kept as conflict
  copies (S3/S4/S5).
- **A4** Phone, laptop and farm converge after any order of offline edits
  and reconnects; nothing is duplicated (S6).
- **A5** Automations and board cards that synced from other devices never
  run on the phone unless moved to it (phase 9 `runs_on`).
- **A6** No server-only, terminal or desktop-agent UI appears on Android;
  nothing is shown disabled or broken.
- **A7** The vault key never exists in plaintext on disk; uninstall removes
  all local data.
- **A8** The APK passes the license gate; notices are shown in About.

## 9. Open decisions

- Chaquopy versus Briefcase (decided by spike items 1–2).
- Whether phones may *run* automations at all (battery and doze), or only
  view and edit them. The proposed default is view and edit only:
  `runs_on` never defaults to a phone.
- Minimum Android version for the embedded runtime (today the app's
  `minSdk` is 24).
