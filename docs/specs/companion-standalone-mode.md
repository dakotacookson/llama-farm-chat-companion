# SPEC-COMPANION-STANDALONE-MODE-001

**Feature:** Harness standalone/hybrid mode (desktop GUI + TUI; Android as a new app)
**Branches:** `feat/companion-standalone-mode` in **both** `Llama-RPC-Farm` and
`llama-farm-chat-companion` (separate commits per repo)
**Status:** Rev 2 — phases 1–3 in progress
**Product:** Llama Farm Harness — farm, desktop companion, `lrf` TUI, new standalone Android app

---

## 0. Rev 2 decisions (supersede anything below that disagrees)

1. **The local sidecar is the farm app itself**, started in a
   `FARM_MODE=standalone` profile. It is not a second backend and not a port of
   the Harness to Node. Desktop GUI (Electron) and TUI (`lrf`) are both clients
   of that sidecar through the same `/api/assistant/*` API they already use
   against a farm. This keeps one codebase (§1) and gives the TUI standalone for
   free.
2. **Work spans two repos.** Mode flag, capability registry, loopback binding,
   launch-token auth, and server-only hiding live in **Llama-RPC-Farm** (the
   only place that can make a feature absent from the *API*, acceptance #6).
   Sidecar supervision, first-run choice, and the `/login` bridge live in the
   **companion**. The TUI changes live in `Llama-RPC-Farm/tui`.
3. **Identity ≠ transport token.** The Harness store is AES-GCM encrypted with a
   key derived from the caller's access key, and the owner id is
   `sha256("assistant:"+key)`. A key that changes per launch would orphan all
   history on every restart. Therefore:
   - a **stable local profile key** (`local-…`, admin) is created once in the
     standalone data dir and owns all data;
   - a **per-launch token** (random, 256-bit) authenticates loopback clients and
     is mapped to the profile key inside `access` (same seam as session
     cookies). Clients never see the profile key.
4. **"No login" is not a gate bypass.** The default-deny middleware stays on.
   Standalone works because every client presents the launch token. A request
   with no token is still 401.
5. **Desktop GUI and TUI ship standalone in phases 1–3.** Android standalone is
   a **new app** (§4.4) on its own track; it cannot host the Python sidecar the
   same way, so it is not part of phases 1–3. The existing Android companion
   stays connected-only.
6. **Design is matched 1:1.** No new visual language, tokens, or components:
   - companion first run reuses the existing setup card and its existing
     `.tabs` segmented control (*Use locally* | *Connect to a farm*);
   - Local status reuses the toolbar host/dot/status strip;
   - GUI hiding reuses `features` → `_featureTabAllowed`/`_applyFeatureTabs`;
   - TUI uses the existing login screen and `listPicker` modal patterns
     (`tui-shell` house rules: slash commands open modals).
7. **Sync = adopt + latest wins, offline-first, every reconnect.** On first
   sync after joining a farm, local profile data (including auth items) is
   attached to the logged-in farm user. After that the device **keeps its
   local profile as a full working copy**: offline it works exactly like
   local-only, and every time it reaches the farm again it syncs both ways.
   The newest timestamp is the source of truth for every record (§9). The TUI
   and the desktop GUI share the one local profile, so both sync through it.
8. **Existing users are unaffected.** A saved connection (companion `config.json`
   `url`, TUI `harness.json`/shared `auth.json`/env/flags) means connected mode;
   the first-run choice appears only when nothing is configured.

---

## 1. Summary

Ship one Harness with two modes:

- **Standalone** — a self-contained Harness with local data and an
  OpenAI-compatible model provider. No farm server and no login required.
- **Connected** — optionally pair with a farm. Server-only features unlock and
  local data can sync to the server (phase 8+).

One codebase with a capability registry that enables or hides features by mode.

---

## 2. Goals

1. Run the Harness (desktop GUI and TUI) without a farm server.
2. Require no login for local use.
3. Support an OpenAI-compatible endpoint as the only inference source.
4. Keep the full local tooling surface: chat, tools, terminal/fs, memory, agents,
   board, automations, skills, prompts, catalogs, MCP.
5. Bundle all farm addons and catalogs required for standalone use.
6. Sync local data to a server when the user later pairs.
7. Keep connected features intact when a farm is available.

## 3. Non-goals

- No bundled llama.cpp, no model weights.
- No GPU/CUDA/Metal/Vulkan backend management.
- No cluster control, swap manager, gateway, peer/RPC routing in standalone.
- No silent local-to-farm data loss.
- No separate app fork (the Android standalone app reuses the farm UI; §4.4).

---

## 4. Modes

### 4.1 Standalone (sidecar)

The farm process started with `FARM_MODE=standalone`:

| Concern | Standalone behavior |
|---|---|
| Bind | `127.0.0.1` only, random free ports (UI, plain addon surface, provider bridge) |
| TLS | none (loopback HTTP); clients must accept `http://127.0.0.1` for this mode only |
| Data dir | `LLAMA_FARM_DATA_DIR`, default per-user `llama-farm-standalone/` (see §10) |
| Gateway :8090 | off |
| Swap/RPC/peers | off: no swap reconcile/push, no reaper, no rpc-tls proxies, no agent-token rotation, no local master registration, no stats/captures, no HF cache cleanup |
| Kept | Harness, board scheduler, automations, chief tick, Farm Addons (MCP/Skills/Prompts/Agents/Plugins/Memory/Terminal), memory brain |
| Identity | stable local profile key (admin) + per-launch token (§5) |
| Setup wizard | never shown (`setup_wizard_done: true` on profile creation) |
| Runtime file | `<data_dir>/standalone-runtime.json` (0600): `{url, token, pid, port, addons_port, version, started}`; removed on clean exit |
| Single instance | one sidecar per data dir (lock); a second client attaches via the runtime file |

### 4.2 Connected

- Farm pairing/login optional and explicit (existing companion and TUI flows).
- Server-only features available per the farm's own key grants.
- The local sidecar is stopped while connected (phases 1–3). Its data stays on
  disk; choosing *Use locally* again returns to it unchanged. Upload is phase 8.

### 4.3 First run and `/login`

- **Companion:** when no connection is saved, the existing setup card shows its
  `.tabs` control: **Use locally** (default) | **Connect to a farm**. *Use
  locally* starts the sidecar and opens the Harness. *Connect* is today's form.
- **TUI:** when nothing is configured, a `listPicker`-style modal offers **Use
  locally** | **Connect to a farm**. `lrf --local` skips the prompt.
- **`/login`** (GUI inside the companion, and TUI): opens the existing
  connect/login flow. In the GUI it navigates to
  `llamafarm-companion://login`, which the companion intercepts (never handed to
  the OS) and shows the setup card on the *Connect* tab. In the TUI it opens the
  existing login screen. Only offered where a client can act on it (companion
  cookie present, or the TUI).
- **`/local`** (TUI) and the companion menu **Use locally** switch back to the
  sidecar.
- Deep links may propose a farm but never silently connect (existing rule).

### 4.4 Android standalone (new app, separate track)

There is no standalone Android app today; the existing APK is a WebView shell
for a farm. A standalone Android app must host the Harness backend on-device.
Options to evaluate in its own spec (not phases 1–3):

- embed the farm Python subset via an on-device Python runtime (one codebase,
  large APK, some addons unavailable: Docker/Open Terminal, ONNX wheels per ABI);
- or connect the Android app to a user's desktop sidecar over LAN/Tailscale
  (not standalone, but no farm needed).

Decision deferred to `SPEC-ANDROID-STANDALONE-001`.

---

## 5. Auth and identity

### Standalone

- **Local profile key**: generated on first standalone boot
  (`local-<url-safe 32 bytes>`), stored as an admin access key in the sidecar's
  own `settings.yaml` (data dir, 0600). It owns the Harness store, boards,
  memory. Profile metadata (`profile_id`, device name, created) is in
  `settings.yaml: standalone:`.
- **Launch token**: generated by the spawning client and passed to the sidecar
  in the environment (`FARM_STANDALONE_TOKEN`), or generated by the sidecar when
  absent. Written only to the 0600 runtime file. Compared in constant time and
  resolved to the profile key by `access.request_key` /
  `request_token_from_scope` (and the aggregator MCP identity), so `_owner()`
  and the store key are stable across launches.
- The sidecar rejects requests whose `Host` is not a loopback name (DNS
  rebinding guard).
- No password, no account, no server login. Local permissions still gate
  terminal/fs/tool access.
- Provider and other secrets use the existing Fernet vault (key file outside the
  data dir). OS-keychain backing for the vault key is a phase 10 item.

### Connected

Unchanged: farm pairing/login is separate from local identity; auth is required
only to connect/sync; pairing links stay explicit and user-confirmed.

---

## 6. Provider

(Phase 4.) Settings → Provider: base URL, API key, model, context limit;
optional embeddings / rerank / decision endpoints. OpenAI-compatible only.
Reuse the farm's existing provider plumbing (`prov:` providers, Ollama Cloud,
OpenRouter) rather than adding a new path. Standalone chat without a reachable
endpoint must say so and link to Provider settings.

## 7. Built-in memory and intelligence

(Phase 5.) Unchanged from rev 1: file brain + FTS5, episodic/semantic/graph,
local embedding, reranker with lexical fallback, decision model with heuristic
fallback, optional Qdrant/Obsidian. Pin versions/hashes; license inventory
before shipping; rebuild indexes when defaults change.

## 8. Addons and catalogs

(Phases 6–7.) Unchanged from rev 1, plus: server-only filtering uses the §12
capability registry, not a second list.

## 9. Sync

(Phases 8–9.) **Rev 2 replaces rev 1's "server wins" with latest-timestamp-wins.**

- **Joining a farm adopts the local profile into the farm user.** On the first
  sync after login/pairing, every local item (settings and identity-scoped
  "auth items": provider/MCP/cloud credentials, harness grants, skills,
  prompts, agents, plus chats, boards, todos, memory, automations, artifacts)
  is uploaded and attached to the *authenticated farm user's* key, not to a
  new or shared identity.
- **Conflict rule for all domains: the newest `updated_at` is the source of
  truth**, on either side, per record. Ties go to the server.
- **Clock skew guard:** at pairing the client measures its offset from the
  server clock (`/api/app-version` time) and normalizes local timestamps
  before comparing; a device clock that is far off is reported, not trusted.
- **Losing versions are kept** as revision copies (not shown by default), so
  a wrong winner is recoverable.
- **Deletes are timestamped tombstones** and compete under the same rule.
- **Credentials sync only into the server vault** for that user (encrypted,
  `*_set` flags in API responses), never into plaintext settings or YAML.
- Idempotency keys for automations/agents/board runs, paged cursors, and hash
  compare for binaries are unchanged from rev 1.

### 9.1 Offline-first lifecycle (decided)

The device's local profile is never thrown away once a farm is joined; it is
the offline copy of that farm user.

1. **Local-only, never joined:** everything works with no farm (phases 1–3).
2. **First join** (`/login` or pairing): adopt — upload all local records to
   the farm user (above); then pull that user's farm records down.
3. **Online:** changes made locally (TUI `--local`, desktop *Use locally*) go
   into the local outbox and are pushed in the background; farm changes made
   elsewhere are pulled. Using the farm directly (TUI/GUI connected mode) is
   still allowed; those records come down on the next pull.
4. **Offline** (laptop with no network, farm down): the client falls back to
   the local profile with no prompt; all Harness features that do not need a
   server-only capability keep working. Writes queue in the outbox with their
   local `updated_at`.
5. **Reconnect:** push outbox, then pull since the last cursor; every record
   resolves by newest `updated_at` (skew-normalized, ties to server), losers
   kept as revisions, deletes as tombstones. Repeats on every reconnect, not
   only the first.
6. **Leaving a farm** (logout): local profile stays usable as local-only; it
   stops syncing until the next login (which re-adopts as in step 2).

The sync link (farm URL, farm user, last cursors, clock offset) is stored in
the standalone data dir, so the TUI and the desktop GUI resume the same sync
whichever one runs. Only one sync worker runs per profile (the sidecar owns
it), so two clients never push twice.

Resolved (was open): **connected devices keep a local copy** — the local
profile.

---

## 10. Data and packaging

Default standalone data dir (override with `LLAMA_FARM_DATA_DIR`):

| OS | Path |
|---|---|
| Linux | `$XDG_CONFIG_HOME/llama-farm-standalone` (`~/.config/…`) |
| macOS | `~/Library/Application Support/LlamaFarmStandalone` |
| Windows | `%APPDATA%\LlamaFarmStandalone` |

Shared by the desktop companion and the TUI so both see the same profile.

**Sidecar resolution** (first match wins, companion and TUI alike):

1. `LLAMA_FARM_SIDECAR` — a command line (e.g. a farm binary path, or
   `/path/.venv/bin/python /path/src/app.py`);
2. bundled binary next to the app (`resources/sidecar/llama-farm[.exe]`, phase 10);
3. a sibling dev checkout `../Llama-RPC-Farm` with `.venv` (development only).

If none resolves, the client says so with the exact env var to set; it never
falls back to connected mode silently.

Ship (phase 10): Electron shell, frozen farm sidecar (existing
`packaging/app.spec`, standalone profile), GUI assets, bundled addons/catalogs,
local memory components. Do not ship llama.cpp, weights, or cluster binaries.

## 11. Security

- Loopback bind only; random ports; per-launch token; runtime file 0600.
- Host-header allowlist on the sidecar (loopback names only).
- Default-deny gate unchanged; server-only routes return 404 in standalone.
- Strict CSP/WebView hardening unchanged; the sidecar view gets no preload/Node.
- No remote content in standalone: the Google Fonts `<link>` is omitted when
  the sidecar renders `index.html` (fonts fall back to the local stack).
- Deep-link confirmation unchanged.
- Signed catalogs/updates and tamper-evident cache: phases 7 and 10.

## 12. Capability registry

One registry in the farm (`src/standalone.py`), surfaced to every client.

- `/api/auth/me` and `/api/app-version` return `mode: "standalone" | "farm"`.
  `/api/auth/me` also returns `capabilities: {id: bool}`.
- In standalone, `features_for_record` applies a **mode mask** on top of the
  key's own grants (the local key is admin, so without the mask admin would see
  everything).
- `IpGateMiddleware` answers **404** for a server-only path in standalone
  (absent, not 403), before the key gates.
- The GUI hides tabs from `capabilities` through the existing
  `_featureTabAllowed`/`_applyFeatureTabs` path; the TUI hides server-only
  commands the same way.

Server-only capabilities (hidden/absent in standalone):

| Capability | GUI tabs | API prefixes (examples) |
|---|---|---|
| `cluster` | dashboard, visualizer, machines, groups | `/api/machines`, `/api/discover`, `/api/hardware`, `/api/readiness`, `/api/groups`, `/api/rpc-map`, `/api/rpc-security`, `/api/model-sync` |
| `serving` | launch, servegroups, swapmetrics, perf, logs | `/api/launch`, `/api/swap`, `/api/swap-groups`, `/api/stats`, `/ws/logs`, `/ws/sched` |
| `models` | models, downloads | `/api/downloads`, `/api/hf`, model CRUD/tune |
| `engines` | — | `/api/install-llama-cpp`, `/api/tools/install`, `/api/engines` |
| `tests` | chat, vision, audio, embeddings, decision | `/api/chat`, `/api/vision`, `/api/audio`, `/api/embeddings`, `/api/decision` |
| `access` | access, client-config, setup-guide | `/api/access`, `/api/views`, `/api/endpoints`, `/api/setup`, `/api/auth/sso` admin |
| `code_terminals` | terminal (admin PTY) | `/api/terminal`, `/ws/terminal` |

The exact path list is the code (`src/standalone.py`), with a test asserting the
Harness boot calls stay reachable.

## 13. UI and UX

- Same visual language as the farm Harness and the existing companion shell (§0.6).
- Clear Local vs Connected status (toolbar host shows **Local**).
- Server-only controls hidden in standalone, not disabled.
- First-run choice and `/login` per §4.3.
- Standalone Settings tab only in standalone (phase 6).
- Unreachable provider/sidecar produces actionable guidance.

Design skills to load before UI work (from `Llama-RPC-Farm/agents/`):
`tui-shell`, `ui-shell`, `ui-gui-editing`, `ui-assistant`.

---

## 14. Acceptance criteria

Phases 1–3 (this branch):

- **A1** Sidecar boots with `FARM_MODE=standalone`: binds 127.0.0.1 on random
  ports, writes the runtime file, starts no gateway/swap/RPC/peer services.
- **A2** With the launch token, `/api/auth/me` reports `logged_in: true`,
  `mode: "standalone"`, `needs_setup: false`, `setup_wizard_required: false`.
  Without it, `/api/*` is 401.
- **A3** The Harness owner is identical across two launches with different
  tokens (history survives restart).
- **A4** Server-only API paths return 404 in standalone; Harness boot paths
  (`/api/assistant/config`, `/api/assistant/chats`, `/api/assistant/settings`,
  `/api/settings`, `/api/themes*`, `/api/addons/*`) stay reachable.
- **A5** In standalone the GUI hides every server-only tab; in farm mode nothing
  changes (existing feature tests stay green).
- **A6** Companion: with no saved connection the setup card offers *Use
  locally* | *Connect to a farm*; *Use locally* starts/attaches to the sidecar
  and loads the Harness with no login prompt; a saved connection skips the choice.
- **A7** `/login` in the companion GUI opens the connect form; in the TUI it
  opens the login screen; `/local` returns the TUI to the sidecar.
- **A8** TUI: `lrf --local` attaches to a running sidecar via the runtime file
  or starts one; plain `http://127.0.0.1` is accepted only for that URL.
- **A9** A non-loopback `Host` header is refused by the sidecar.

Later phases: rev 1 criteria 2–14 (provider, memory, settings tab, sync,
idempotency, packaging, licenses), with criterion 10 changed to
latest-timestamp-wins per §9, plus (phases 8 and 11):

- **S1** A never-joined device works fully local-only (TUI and GUI).
- **S2** First `/login` uploads all local records, including auth items, to
  that farm user; credentials land only in the server vault.
- **S3** Offline laptop: edits made with no network sync up on the next
  connection, without user action; farm edits made meanwhile come down.
- **S4** Same record edited on both sides while offline: newest
  `updated_at` wins after skew normalization; the loser is a revision.
- **S5** A delete made offline beats an older farm edit, and loses to a newer
  one.
- **S6** Repeated offline/online cycles never duplicate records (idempotent
  push).
- **S7** TUI and GUI on the same laptop share one sync state; running both
  never pushes twice.

## 15. Phases

1. Spec rev 2, capability registry, mode flag. *(farm)*
2. Standalone sidecar profile: loopback/random ports, service gating, local
   profile key, launch token, runtime file, host guard. *(farm)* Sidecar
   resolution + supervision. *(companion, TUI)*
3. First-run choice + `/login` + `/local`. *(companion, TUI, farm GUI command)*
4. OpenAI-compatible provider + settings.
5. Built-in memory defaults and fallbacks.
6. Bundled addons/catalogs + standalone Settings tab.
7. Signed local catalog cache.
8. Sync engine: outbox, import, revisions, conflicts.
9. Idempotency for boards/agents/automations.
10. Packaging (frozen sidecar in installers), signing, keychain-backed vault key,
    license inventory, diagnostics.
11. Offline/reconnect/conflict test matrix (S1–S7).
12. Android standalone app (own spec).

## 16. Risks and pitfalls

Rev 1 list, plus:

- Per-launch keys silently orphaning history (mitigated by §0.3; A3 tests it).
- Hard-coded `8199`/`8198` self-calls in the farm (plain addon MCP URL for ACP,
  automation base, Qdrant proxy) must follow the standalone ports.
- TUI's loopback `http→https` upgrade would break the sidecar URL.
- Companion AGENTS.md says "no local state": standalone changes that charter for
  desktop; update AGENTS.md in both repos.
- Running a farm and a standalone sidecar on the same machine: ports and data
  dirs must never collide (random ports + separate data dir).

## 17. Open decisions

- Exact local profile migration rules when a profile is later paired (phase 8).
- Conflict-artifact UI and retention policy.
- Whether catalogs sync from server or remain versioned bundles.
- Android standalone architecture (§4.4).
