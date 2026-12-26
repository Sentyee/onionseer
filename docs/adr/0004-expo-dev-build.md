# ADR 0004 — Expo with a development build

- **Status:** Accepted
- **Context:** push notifications, camera, OCR and SQLite require native code; Expo Go does not include the required native modules.
- **Decision:** use Expo with a project-specific development build compiled in the cloud with EAS. Use EAS profiles `development` (dev client), `preview` (release APK for testing) and `production` (release AAB).
- **Consequences:** no Expo Go; a new development build is only needed when native dependencies or native configuration change. Production builds keep `usesCleartextTraffic=false` and use HTTPS; the `preview` profile alone may opt into local HTTP via `PREVIEW_ALLOW_CLEARTEXT=1` for emulator smoke tests.
