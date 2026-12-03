# Staging and promotion

1. PRs target `staging`.
2. Push to `staging` builds Android + desktop installers and publishes a
   **prerelease** tagged `stage-<version>-<run>`.
3. Staging never creates `release-*` tags and never moves `main-latest`.
4. Download and test the stage APK/installers.
5. Manually run **Promote staging to main**.
6. `main` builds the production release and updates `main-latest`.

Do not promote until the stage artifacts pass testing. `main` stays protected.
