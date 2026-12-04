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
- Desktop builds are unsigned unless signing secrets are added to the
  workflow. macOS Gatekeeper and Windows SmartScreen will warn on unsigned
  first runs.
- Release checksums are signed with `RELEASE_SIGNING_KEY_B64`; verify with
  `release-signing-public.pem` before installing.
