# Onionseer

[![Backend CI](https://github.com/Sentyee/onionseer/actions/workflows/backend.yml/badge.svg)](https://github.com/Sentyee/onionseer/actions/workflows/backend.yml)
[![Mobile CI](https://github.com/Sentyee/onionseer/actions/workflows/mobile.yml/badge.svg)](https://github.com/Sentyee/onionseer/actions/workflows/mobile.yml)
[![Version](https://img.shields.io/badge/version-v1.0.0-1F5C3A)](https://github.com/Sentyee/onionseer/releases)
[![Android](https://img.shields.io/badge/Android-Expo%20SDK%2058-3DDC84)](mobile/app.json)

**Onionseer** is an offline-first Android app with a Spring Boot backend for managing household food across three locations — **Pantry, Fridge and Freezer** — so a household wastes less, coordinates shopping better and eats a more balanced diet. Add and edit batches without a connection, calculate expiry on-device, scan receipts with local OCR and compare prices using only the household's own confirmed receipts. English and Spanish from the first screen.

| Light | Dark |
|---|---|
| <img src="docs/screenshots/inventory-light.png" width="270" alt="Inventory in light theme"> | <img src="docs/screenshots/inventory-dark.png" width="270" alt="Inventory in dark theme"> |

More emulator screenshots (light and dark, no personal data) in [`docs/screenshots/`](docs/screenshots/).

## Features

- **Location-aware inventory and smart expiry:** sealed/opened/thawed batches, prepared dishes, shelf-life rules by food, group and location (e.g. freezing recalculates the date). Expiry alerts and optional daily summaries are sent by the server through FCM.
- **Shared households:** multiple users and households, `ADMIN`/`MEMBER` roles, single-use invitations, delta synchronization without WebSockets and movement history.
- **Shopping list:** manual items, automatic priority items from minimum stock and diet suggestions (`DIET_SUGGESTION`) without duplicates; buying adds a batch to inventory.
- **Balanced diet:** weekly analysis by food groups (no calories or external recipe providers), pantry warnings and deterministic shopping suggestions.
- **Barcodes and receipts:** `expo-camera` scanner backed by Open Food Facts through the backend; local ML Kit receipt OCR with mandatory review; only recognized text is uploaded.
- **Household prices:** monthly spending by store and food group, per kg/L/unit comparison and history using only the household's `CONFIRMED` receipts.
- **Waste statistics:** monthly consumed and discarded amounts by unit and group, estimated value from the household's latest confirmed price, waste rate and top discarded items.
- **Complete account and polish:** password reset through a deep link (`onionseer://reset-password`), account deletion with local cleanup, `System/Light/Dark` theme, accessibility (TalkBack, AA contrast, 48 dp targets and 200 % font scale) and loading/empty/error/offline states on every screen.

## Screenshots

| Inventory | Shopping | Diet |
|---|---|---|
| <img src="docs/screenshots/inventory-light.png" width="220" alt="Inventory"> | <img src="docs/screenshots/shopping-light.png" width="220" alt="Shopping"> | <img src="docs/screenshots/nutrition-light.png" width="220" alt="Diet"> |
| **Prices** | **Waste statistics** | **Receipt review** |
| <img src="docs/screenshots/prices-light.png" width="220" alt="Prices"> | <img src="docs/screenshots/stats-light-top.png" width="220" alt="Waste statistics"> | <img src="docs/screenshots/receipt-review-light.png" width="220" alt="Receipt review"> |
| **Settings and theme** | **Licenses** | **Sign in** |
| <img src="docs/screenshots/settings-light-appearance.png" width="220" alt="Settings"> | <img src="docs/screenshots/licenses-light.png" width="220" alt="Licenses"> | <img src="docs/screenshots/login-light.png" width="220" alt="Sign in"> |

[`docs/screenshots/`](docs/screenshots/) contains the full set in light and dark: sign-in and password recovery, households, inventory, batch editing, scanner, products, shopping, diet, receipts, prices, price detail, statistics, settings, account deletion, licenses, notifications and 200 % font examples.

## Architecture

```mermaid
flowchart LR
    subgraph Android["Android app (Expo SDK 58 + strict TypeScript)"]
        UI["Screens / Expo Router<br/>Paper + Figtree theme"]
        DOM["Pure TS domain<br/>expiry · diet · prices · waste"]
        DB[("SQLite + Drizzle<br/>offline source of truth")]
        OCR["Local OCR<br/>ML Kit Text Recognition v2"]
        CAM["Camera<br/>expo-camera / image-picker"]
        UI --> DOM --> DB
        CAM --> OCR --> UI
    end

    subgraph Backend["Spring Boot 4.1.4 backend (Java 21, modular monolith)"]
        API["REST /api/v1 · JWT + refresh · rate limiting"]
        MOD["auth · users · households · catalog · inventory<br/>shopping · nutrition · receipts · prices · stats<br/>notifications · sync"]
        API --> MOD
    end

    DB <-->|"delta sync<br/>pull/push"| API
    Backend --> PG[("PostgreSQL 16<br/>Flyway")]
    Backend --> FCM["Firebase Cloud Messaging<br/>(expiry notifications)"]
    Backend --> OFF["Open Food Facts v3<br/>(barcodes, Caffeine cache)"]
    Backend --> SMTP["SMTP<br/>(Mailpit in development)"]
```

- **Modular monolith:** one package per module (`api` → `service` → `repository`/`domain`), no microservices; dependency rules are checked with ArchUnit. External services sit behind project-owned interfaces (`PushSender`, `BarcodeProductProvider`, `PasswordResetSender`).
- **Offline-first:** screens read only from SQLite; network calls only refresh local caches. UUIDs are generated on the client and deletes are logical.
- **Synchronization:** pull/push deltas with an opaque `(timestamp, entity, id)` cursor, no WebSockets. The server always sets `updated_at`.
- **Calculation parity:** expiry, diet, prices and waste statistics have pure TypeScript (app) and Java (backend) domains with the same rules and `HALF_UP` rounding.
- More detail in [`docs/02-architecture.md`](docs/02-architecture.md) and ADRs [`0001`](docs/adr/0001-modular-monolith.md)–[`0008`](docs/adr/0008-production-security.md).

## Quick start

Requirements: Git, Docker Desktop (with Docker Compose) and PowerShell. For the app: Node 22 LTS (`.nvmrc`), JDK 21 only for backend work, Android SDK/emulator and an Expo/EAS account to build the development client.

```powershell
# 1) Clone and start backend + PostgreSQL + Mailpit (development)
git clone https://github.com/Sentyee/onionseer.git
cd onionseer
Copy-Item .env.example .env
docker compose up --build
```

While it runs:

- **Swagger UI:** <http://localhost:8080/swagger-ui.html> (development only; disabled in `prod`)
- **Health:** <http://localhost:8080/actuator/health>
- **Mailpit:** <http://localhost:8025> (password-reset emails in development)
- **PostgreSQL:** `localhost:5432`, database `onionseer` (values from `.env`)

The defaults in `.env.example` are for local development only. Change `DB_PASSWORD` before exposing anything; production requires the `prod` profile with real secrets (see [Production](#production)).

### Android app in development

The app does not run in Expo Go; use a project-specific **development build**.

```powershell
cd mobile
Copy-Item .env.example .env    # emulator: EXPO_PUBLIC_API_URL=http://10.0.2.2:8080/api/v1
npm ci                         # Node 22 LTS
npx expo start
```

To install a development build (only when native dependencies or native config change):

```powershell
npm install -g eas-cli
eas login
eas build --profile development --platform android
```

Install the build on the emulator (`adb install <path.apk>`) and then run `npx expo start`. `mobile/.env` and `mobile/google-services.json` are ignored by git; without `google-services.json` the app works but cannot obtain an FCM token. Real push notifications require a physical device with a Firebase project and a development build (see [ADR 0004](docs/adr/0004-expo-dev-build.md)).

For a physical device on the same network as the local backend, set `EXPO_PUBLIC_API_URL` to your PC's LAN IP (e.g. `http://192.168.1.50:8080/api/v1`), not `localhost`.

## Five-minute tour

1. **Account and household:** open the app, register and create a household (or join with a code).
2. **Inventory:** add a product or scan a barcode, then save a batch in Pantry, Fridge or Freezer. Review the calculated expiry date and state.
3. **Consume and discard:** consume part of a batch or discard with a reason; the movement is stored locally and synced when online.
4. **Shopping list:** mark a product as priority with a minimum quantity to see `AUTO_PRIORITY`; add manual items or suggestions from the **Diet** tab and buy one to add it to inventory.
5. **Receipts and prices:** in **Receipts**, capture or pick a receipt photo; OCR runs on-device, review the lines and confirm (works in airplane mode). In **Prices**, inspect monthly spending by store/group and per kg/L/unit comparison.
6. **Waste:** open **Waste statistics** from Settings or the Inventory header: monthly consumed/discarded, estimated value, waste rate and top discarded items.
7. **Account and theme:** in **Settings**, switch `System/Light/Dark`, try “Forgot your password?” (the email arrives in Mailpit in development) or delete a test account. **Licenses** lists third-party attributions.

### Minimal API walkthrough (curl/PowerShell)

```powershell
# Register and log in
Invoke-RestMethod -Method Post -Uri http://localhost:8080/api/v1/auth/register `
  -ContentType 'application/json' -Body '{"email":"demo@example.com","password":"Password123","displayName":"Demo"}'
$login = Invoke-RestMethod -Method Post -Uri http://localhost:8080/api/v1/auth/login `
  -ContentType 'application/json' -Body '{"email":"demo@example.com","password":"Password123"}'
$headers = @{ Authorization = "Bearer $($login.accessToken)" }

# Create a household and read this month's waste statistics
$household = Invoke-RestMethod -Method Post -Uri http://localhost:8080/api/v1/households `
  -Headers $headers -ContentType 'application/json' -Body '{"name":"Home"}'
Invoke-RestMethod -Uri "http://localhost:8080/api/v1/households/$($household.id)/stats/waste" -Headers $headers
```

The complete endpoint and contract reference is in [`docs/04-api.md`](docs/04-api.md) and Swagger UI with the development backend running.

## Environment variables

### Backend and Docker Compose (`.env` at repository root)

| Variable | Purpose | Development default |
|---|---|---|
| `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_PORT` | PostgreSQL | `onionseer`, `onionseer`, `onionseer` (change it), `5432` |
| `BACKEND_PORT` | Backend HTTP port | `8080` |
| `MAILPIT_SMTP_PORT`, `MAILPIT_UI_PORT` | Local Mailpit | `1025`, `8025` |
| `PASSWORD_RESET_MODE` | `smtp`, `log`, `noop` or `auto` | `smtp` (Mailpit in development) |
| `PASSWORD_RESET_FROM` | Password-reset sender address | `no-reply@onionseer.local` |
| `PASSWORD_RESET_TTL_MINUTES` | Reset link lifetime (minutes) | `30` |
| `RATE_LIMIT_ENABLED`, `RATE_LIMIT_TRUST_FORWARDED_FOR`, `RATE_LIMIT_*_LIMIT` | In-memory rate limiting | enabled; limits in `application.yml` |
| `OPENFOODFACTS_BASE_URL`, `OPENFOODFACTS_USER_AGENT` | Open Food Facts URL and User-Agent | public URL and development UA (real UA required in `prod`) |
| `OPENFOODFACTS_CONNECT_TIMEOUT`, `OPENFOODFACTS_READ_TIMEOUT` | Provider timeouts | `2s`, `4s` |
| `BARCODES_CACHE_POSITIVE_TTL`, `BARCODES_CACHE_NEGATIVE_TTL`, `BARCODES_CACHE_MAX_SIZE` | Caffeine barcode cache | `24h`, `1h`, `10000` |
| `NOTIFICATIONS_PUSH_MODE` | `auto`, `firebase` or `noop` | `auto` (`NoopPushSender` without credentials outside `prod`) |
| `FIREBASE_CREDENTIALS_PATH` or `FIREBASE_PROJECT_ID`/`FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY` | FCM credentials | empty in development; required in `prod` |

### Backend in production (`SPRING_PROFILES_ACTIVE=prod`)

With the `prod` profile, `ProductionConfigValidator` **fails startup** with a clear error list if values are missing or still development defaults:

| Variable | Requirement |
|---|---|
| `JWT_SECRET` | Real secret of at least 32 bytes, not the development value |
| `DB_URL`, `DB_PASSWORD` | Real JDBC URL and non-development password |
| `SPRING_MAIL_HOST`, `SPRING_MAIL_PORT`, `SPRING_MAIL_USERNAME`, `SPRING_MAIL_PASSWORD`, `PASSWORD_RESET_FROM` | Real SMTP; `PASSWORD_RESET_MODE=smtp` (or `auto` with SMTP) |
| `NOTIFICATIONS_PUSH_MODE=firebase` and FCM credentials | Required |
| `OPENFOODFACTS_USER_AGENT` | `App/Version (contact)` format with a real contact |

In `prod`, Swagger/OpenAPI and actuator endpoints other than `health` are disabled, and unknown routes return `404` `ProblemDetail`. HSTS is delegated to the TLS proxy (which must terminate HTTPS); production does not enable cleartext traffic.

### Mobile app (`mobile/.env`)

| Variable | Purpose |
|---|---|
| `EXPO_PUBLIC_API_URL` | API base URL embedded in the bundle (e.g. `http://10.0.2.2:8080/api/v1` on the emulator or an HTTPS URL in production) |

EAS profiles set their own URL. Firebase configuration is not included in the repository: add `GOOGLE_SERVICES_JSON` as a file environment variable in EAS (secret visibility) if you want FCM tokens in a build; otherwise the app runs without push notifications.

## Testing and quality

```powershell
# Backend: unit tests, PostgreSQL Testcontainers integration tests, ArchUnit and Spotless
cd backend
mvn verify

# App: ESLint/Prettier, strict TypeScript and Jest/React Native Testing Library
cd ../mobile
npm run lint
npx tsc --noEmit
npm test
```

- **Backend:** **220 tests** in `mvn verify` (JUnit 5, Mockito, Testcontainers 2.0.5, ArchUnit and Spotless). Docker is required for integration tests.
- **App:** **519 tests in 50 suites** with Node 22 (pure domain, API, SQLite repositories using `node:sqlite`, screens and static accessibility tests). `npm test` does not need an emulator.
- **CI:** GitHub Actions runs the same checks in `.github/workflows/backend.yml` and `.github/workflows/mobile.yml`.

See [`docs/05-quality.md`](docs/05-quality.md) for testing, security, release and operational details.

## Technical decisions

| Topic | Decision | Reference |
|---|---|---|
| Backend | Spring Boot 4.1.4 modular monolith, Java 21, Jackson 3, PostgreSQL 16 and Flyway | [ADR 0001](docs/adr/0001-modular-monolith.md) |
| Synchronization | Pull/push deltas with opaque cursor and logical deletes, no WebSockets | [ADR 0002](docs/adr/0002-delta-sync.md) |
| Expiry | Calculated in pure TypeScript on the client; server stores and validates it | [ADR 0003](docs/adr/0003-client-side-expiry.md) |
| App | Expo SDK 58 with development build, strict TypeScript and 4-tab bottom navigation | [ADR 0004](docs/adr/0004-expo-dev-build.md) |
| Receipts | Local ML Kit OCR; only text is uploaded and review is mandatory | [ADR 0005](docs/adr/0005-local-ocr.md) |
| Prices | Only the household's confirmed receipts, offline-first calculation with backend parity | [ADR 0006](docs/adr/0006-confirmed-receipt-prices.md) |
| Waste | Offline-first statistics with estimated value and backend parity | [ADR 0007](docs/adr/0007-offline-waste-stats.md) |
| Production | Fail-fast `prod` profile, rate limiting, SMTP behind interface and EAS release builds | [ADR 0008](docs/adr/0008-production-security.md) |

- **No external recipe or price providers:** diet and prices use project data; only Open Food Facts (ODbL) and FCM are external services, both behind project interfaces.
- **Derived analytics need no extra tables:** prices and waste statistics read existing tables (`inventory_movements`, `inventory_items`, `products`, `food_catalog`, `receipts`, `receipt_lines`, `stores`, `price_observations`).
- **Theme and accessibility:** AA contrast tokens tested in Jest, `primaryText` for text/actions on surfaces, 48 dp targets and static tests against literal colors or font truncation.

## Security and privacy

- **Passwords and sessions:** BCrypt, short-lived JWT (~15 min) and rotating refresh tokens with reuse detection; tokens in `expo-secure-store`.
- **Password reset:** `POST /auth/password/forgot` always returns `202` without revealing whether the email exists; the token is random (32 bytes), stored only as SHA-256, expires in 30 minutes and is consumed once, invalidating sessions and other reset links. Development email is visible in Mailpit.
- **Rate limiting:** in-memory Caffeine limits per IP (or user on `/barcodes/**`) with `429` and `Retry-After`. This is **per instance**; horizontal scaling needs a shared store.
- **Household isolation:** every resource from another household returns `404` (never `403`), including sync and statistics.
- **Receipt privacy:** the receipt photo never leaves the phone; only OCR text reaches the backend and price observations are deleted when a confirmed receipt is deleted.
- **Account deletion:** `DELETE /users/me` removes the account; the app only clears tokens, SQLite, FCM, sync state and theme after the backend confirms `204`. Conflicts (`409`, e.g. last admin) or missing network are shown localized without touching local data.
- **Secrets:** `.env`, `google-services.json`, keystores and private keys are git-ignored and must be supplied via environment variables or EAS environment secrets. Production startup fails fast if development values are used.
- **Dependencies:** no chart, analytics or advertising libraries; all calculations are project-owned.

## Production

### Backend

```powershell
# Example production startup (values are placeholders, not real secrets)
$env:SPRING_PROFILES_ACTIVE = 'prod'
$env:JWT_SECRET = '<secret-at-least-32-bytes>'
$env:DB_URL = 'jdbc:postgresql://<host>:5432/onionseer'
$env:DB_PASSWORD = '<real-password>'
$env:SPRING_MAIL_HOST = '<smtp-host>'
$env:SPRING_MAIL_PORT = '587'
$env:SPRING_MAIL_USERNAME = '<smtp-user>'
$env:SPRING_MAIL_PASSWORD = '<smtp-password>'
$env:PASSWORD_RESET_MODE = 'smtp'
$env:PASSWORD_RESET_FROM = 'no-reply@<your-domain>'
$env:NOTIFICATIONS_PUSH_MODE = 'firebase'
$env:FIREBASE_PROJECT_ID = '<project-id>'
$env:FIREBASE_CLIENT_EMAIL = '<client-email>'
$env:FIREBASE_PRIVATE_KEY = '<private-key>'
$env:OPENFOODFACTS_USER_AGENT = 'Onionseer/1.0 (contact@<your-domain>)'
java -jar backend/target/despensa-0.1.0-SNAPSHOT.jar
```

Put the backend behind a TLS reverse proxy with HSTS and restrict access to the application port. `docker-compose.yml` is for local development (Mailpit included); production should use its own service definitions and secret management.

### Android app with EAS

The app version is **1.0.0** (`mobile/app.json`, `mobile/package.json`). EAS profiles in `mobile/eas.json`:

| Profile | Artifact | API URL | Notes |
|---|---|---|---|
| `development` | APK with Expo dev client | From `mobile/.env` while Metro runs | Local development |
| `preview` | Internal release APK | `http://10.0.2.2:8080/api/v1` | Sets `PREVIEW_ALLOW_CLEARTEXT=1` **only** for local emulator smoke tests |
| `production` | Signed AAB | `https://api.onionseer.example/api/v1` | Documented placeholder; replace with your real HTTPS URL in the EAS build environment (`EXPO_PUBLIC_API_URL`) before release |

```powershell
cd mobile
npx eas-cli@latest build --platform android --profile preview
npx eas-cli@latest build --platform android --profile production
```

- The **keystore** is generated and kept remotely by EAS (`credentialsSource: remote`); no keystores are stored in the repository.
- `google-services.json` is never committed. If you want FCM tokens, add it as an EAS file environment variable named `GOOGLE_SERVICES_JSON` in the relevant EAS environment; `app.config.js` picks it up automatically.
- `production` enforces **HTTPS** and `usesCleartextTraffic=false`; HTTP cleartext is only enabled in `preview` for the emulator smoke test.
- The AAB is built and signed in EAS; this repository does not upload it to Google Play.
- If you fork the project, run `eas init` and update the EAS owner/project ID in `mobile/app.json` to build under your own Expo account.

## Attributions and licenses

- **Figtree** (SIL Open Font License 1.1): `mobile/assets/fonts/Figtree-OFL.txt`; copyright The Figtree Project Authors.
- **`rn-mlkit-ocr`** (MIT, Copyright 2025 ahmeterenodaci): `mobile/assets/licenses/rn-mlkit-ocr-MIT.txt`; uses Google ML Kit Text Recognition v2 with the bundled Latin model.
- **Open Food Facts**: barcode data under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/); attribution is shown in Settings → Licenses and in this section.
- **Mailpit** (MIT): development-only tool that captures local email; not distributed in the app.
- **Spring Boot, Spring Security, Hibernate, Flyway, MapStruct, JJWT, Caffeine, springdoc-openapi, React Native, Expo, React Native Paper, Drizzle ORM, TanStack Query, Zustand, i18next** and other dependencies retain their third-party licenses; Settings → Licenses centralizes attributions for bundled assets and libraries.

## Known limitations

- Android only (iOS is out of scope).
- No public backend deployment or real domain/TLS is included: the production AAB uses the documented HTTPS placeholder and the `prod` profile is validated locally.
- Rate limiting is in-memory per instance; there is no shared store.
- Waste statistics values are estimates based on the household's latest confirmed price; prepared dishes and unpriced movements contribute zero value and are reported separately.
- OCR may misread blurry photos or unusual receipt formats; manual review is mandatory and Spar/other chains use the generic parser.
- There are no recipes or external diet/price providers; there is no background upload (`expo-background-task` is not installed).
- No Google Play submission, and camera/barcode hardware tests on a physical device are left to the device owner.

## Documentation

| Document | Contents |
|---|---|
| [`docs/01-product.md`](docs/01-product.md) | Product features, platforms and scope |
| [`docs/02-architecture.md`](docs/02-architecture.md) | Stack, backend/app architecture, security and release builds |
| [`docs/03-data-model.md`](docs/03-data-model.md) | Database/local schema, expiry calculation and domain rules |
| [`docs/04-api.md`](docs/04-api.md) | REST contracts, rate limiting and synchronization |
| [`docs/05-quality.md`](docs/05-quality.md) | Tests, CI, code quality, security and operations |
| [`docs/06-ui-guidelines.md`](docs/06-ui-guidelines.md) | Theme, components, navigation, accessibility and localization rules for screens |
| [`docs/adr/`](docs/adr/) | Architecture Decision Records 0001–0008 |
| [`AGENTS.md`](AGENTS.md) | Contributor guide, invariants and working conventions |
