# Release signing

The release workflow is signing-ready but cannot sign without certificates in
repository secrets. Nothing in the repo contains or generates a private key.

## Required secrets for a signed release

### Windows desktop
- `WINDOWS_CSC_LINK` — base64 or path/URL to the `.pfx`/`.p12` code-signing cert
- `WINDOWS_CSC_KEY_PASSWORD` — its password

### macOS desktop
- `MACOS_CSC_LINK` — base64 or path/URL to the Developer ID Application cert
- `MACOS_CSC_KEY_PASSWORD`
- `APPLE_ID`
- `APPLE_APP_SPECIFIC_PASSWORD`
- `APPLE_TEAM_ID`

macOS signing/notarization turns on only when all of these are present
(`prepare.mac_signing`), so staging builds without them are skipped.

### Android
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

Android release builds fail without the keystore, by design.

## Local Harness sidecar

The desktop release builds the sidecar from `Llama-RPC-Farm` in CI and stages it
into `desktop/resources/sidecar` before `electron-builder`.

Farm ref resolution order:

1. `workflow_dispatch` input `farm_ref`
2. repository variable `FARM_SIDECAR_REF`
3. `main`

Until the standalone branch is merged, set `FARM_SIDECAR_REF` to
`feat/companion-standalone-mode` so releases bundle the sidecar.

## Verifying a signed build

- Windows: `signtool verify /pa /v <installer>.exe`
- macOS: `codesign --verify --deep --strict <app>` and `spctl -a -vv <app>`
- Android: `apksigner verify --print-certs <apk>`

Do not commit certificates, passwords, keystores, or notarization credentials.
