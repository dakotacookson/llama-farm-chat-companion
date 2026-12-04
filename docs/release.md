# Companion release pipeline

Every push to `main` (and manual `workflow_dispatch`) builds a rolling release:

- an **immutable versioned release** tagged `release-X.Y.Z`
- a moving **`main-latest`** pointer to the newest versioned release
- the newest versioned release marked as the repository's **latest**

Historical builds are never deleted. There are no tag-triggered release
workflows; pushing a `v*` tag does nothing.

## Versioning

`VERSION` at the repo root is the floor, in `MAJOR.MINOR.PATCH` form.
`scripts/next_version.py` computes the next number from published
`release-*` tags:

- first build on a line: `VERSION` itself (e.g. `1.0.0`)
- later builds: next patch on that line (e.g. `1.0.1`, `1.0.2`, ...)
- bump `VERSION` to start a new line (e.g. `1.1.0`)

The workflow exports the computed version and Android `versionCode`
(`major*10000 + minor*100 + patch`). It stamps:

- Android `versionName` / `versionCode` via Gradle properties
- desktop `package.json` / lockfile via `npm version --no-git-tag-version`

Artifact filenames use the computed version, so a download is traceable to
the exact release.

## Jobs

`release.yml` runs:

1. **prepare** — computes version, `versionCode`, commit, and the last
   commits touching `android/` and `desktop/`.
2. **android** — JDK 17 / Gradle 8.7, unit tests, `assembleRelease`, then the
   universal APK.
3. **desktop** — Node 20 + electron-builder on Ubuntu, Windows, and macOS.
4. **linux-arm64** — Electron AppImage + `.deb` for Raspberry Pi / ARM64.
5. **publish** — only after every build succeeds.

`ci.yml` runs the same desktop/Android tests on pull requests without
publishing.

## Assets

| Platform | Files |
|---|---|
| Android | `llama-farm-chat-companion-<version>-android.apk` |
| Linux x64 | `.AppImage`, `.deb` |
| Linux arm64 | `.AppImage`, `.deb` |
| Windows | `...-win-x64-setup.exe`, `...-win-x64-portable.exe` |
| macOS | `.dmg`, `.zip` |

Plus `SHA256SUMS.txt` and `release-manifest.json`:

```json
{
  "release_version": "1.0.0",
  "commit": "…",
  "android_commit": "…",
  "desktop_commit": "…"
}
```

## Publishing behaviour

The publish job:

1. Creates `release-<version>` at the triggering commit and uploads all
   assets.
2. Deletes/recreates `main-latest` as a pointer release with no assets.
3. Marks `release-<version>` as the latest full release.

Builds are serialized in the `companion-release` concurrency group with a
short debounce, so rapid merges batch into one release. A failed build
leaves the previous release untouched.

## Signing

- Android is signed with the private release keystore supplied through
  `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
  `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`. Existing debug-signed
  installs need a one-time uninstall/reinstall.
- Windows desktop builds are Authenticode-signed when
  `WINDOWS_CSC_LINK` / `WINDOWS_CSC_KEY_PASSWORD` are present.
- macOS desktop builds are signed and notarized when all of
  `MACOS_CSC_LINK`, `MACOS_CSC_KEY_PASSWORD`, `APPLE_ID`,
  `APPLE_APP_SPECIFIC_PASSWORD`, and `APPLE_TEAM_ID` are present. Without
  them the dedicated macOS job is skipped so the other platforms still
  publish; an unsigned, Gatekeeper-blocked `.dmg` is never uploaded.
  `electron-builder.config.js` enables the hardened runtime, uses
  `build/entitlements.mac.plist` / `build/entitlements.mac.inherit.plist`,
  and notarizes with `notarytool` under `APPLE_TEAM_ID`. The workflow then
  verifies the Developer ID authority, hardened runtime flag, stapled
  ticket, and Gatekeeper assessment before uploading.
- Release checksums are signed with `RELEASE_SIGNING_KEY_B64`; verify with
  `release-signing-public.pem` before installing.

### macOS "app is damaged / notarization revoked"

`spctl -a -vv` returning **notarization indicates this code has been
revoked** means Apple revoked the ticket for that build (or revoked the
Developer ID certificate used to sign it). Ad-hoc re-signing
(`codesign --sign -`) and `xattr -cr` cannot undo a revocation because the
stapled ticket/certificate is still untrusted.

Fix it by shipping a new build from this workflow, never by patching the
already-downloaded `.app`. Rotate the Developer ID Application certificate
and `MACOS_CSC_LINK` secret if `security find-identity`/`notarytool` reports
the certificate itself as revoked or expired, then cut a fresh release.

### Building on macOS without a Developer ID

A local `npm run dist` on a machine with no Developer ID identity produces an
unsigned `.app`. On Apple Silicon, macOS's AMFI kernel check and XProtect will
refuse to launch it with **"will damage your computer"**, and because the app
is not Developer-ID signed there is no **Open Anyway** button. This is not
Gatekeeper's `spctl` policy layer, so `sudo spctl --global-disable` does not
help.

Use the local self-signed fallback instead:

```bash
cd desktop
npm ci                 # postinstall strips quarantine from Electron
npm run dist:local     # creates a trusted local CA/leaf, signs, verifies
```

`dist:local` sets `MACOS_LOCAL_SIGN=1`, which runs
`scripts/macos-dev-sign.sh` from the `afterSign` hook. The script:

1. Creates a local CA and code-signing certificate in
   `build/local-codesign/` (git-ignored).
2. Imports it into the login keychain and trusts the CA system-wide
   (`sudo` once).
3. Signs nested Mach-O files, frameworks, and helper apps inside-out with the
   hardened runtime, then signs the outer app and strips quarantine.
4. Runs `codesign --verify --deep --strict`.

This is for local builds only. Published releases must use the Developer ID
secrets above and be notarized; the local certificate is not trusted by other
machines.
